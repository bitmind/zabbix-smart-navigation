/*
 * Dashboard menu: previous / next buttons and the menu path in the navigation line of a dashboard
 * ("All dashboards < > Menu / Submenu / [Name]").
 *
 * The order is the order of the dashboards in the main menu (li[data-dashboardid], built by Module.php), so the
 * buttons follow exactly what the menu shows. Nothing happens outside dashboard.view, in kiosk mode (no navigation
 * line, no menu) or when the module menu is not there.
 *
 * ASCII only (non-ASCII as \uXXXX): module assets may be served without charset.
 */
(() => {
	'use strict';

	if (new URLSearchParams(window.location.search).get('action') !== 'dashboard.view') {
		return;
	}

	const ESCAPED_SLASH = '\u0000';

	// Same rules as Module::splitName(): at most three parts, "//" = literal "/", an empty part = no menu.
	const splitName = (name) => {
		const escaped = name.split('//').join(ESCAPED_SLASH);
		const parts = escaped.split('/');
		const unescape = (part) => part.split(ESCAPED_SLASH).join('/');

		if (parts.length === 1) {
			return [unescape(escaped)];
		}

		const limited = parts.length > 3 ? [parts[0], parts[1], parts.slice(2).join('/')] : parts;
		const result = limited.map((part) => unescape(part).trim());

		return result.includes('') ? [name] : result;
	};

	const init = () => {
		const link = document.getElementById('dashboard-direct-link');
		const items = [...document.querySelectorAll('#dashboard li[data-dashboardid]')];

		if (link === null || items.length === 0) {
			return;
		}

		const name_li = link.closest('li');
		const all_li = name_li !== null ? name_li.previousElementSibling : null;

		if (all_li === null) {
			return;
		}

		addButtons(all_li, items, new URL(link.href, window.location.href).searchParams.get('dashboardid'));

		let shown_name = null;

		// Groups as plain breadcrumb items before the name; the link shows only the name.
		const showPath = () => {
			if (link.textContent === shown_name) {
				return;
			}

			const full_name = link.textContent;
			const parts = splitName(full_name);

			for (const group of name_li.parentNode.querySelectorAll(':scope > li.dm-group')) {
				group.remove();
			}

			for (const part of parts.slice(0, -1)) {
				const group = document.createElement('li');
				const label = document.createElement('span');

				group.className = 'dm-group';
				label.className = 'grey';
				label.textContent = part;
				label.title = part;
				group.appendChild(label);
				name_li.before(group);
			}

			shown_name = parts[parts.length - 1];
			link.title = full_name;
			link.textContent = shown_name;
		};

		showPath();

		// The native page writes the full name again after the dashboard properties are saved.
		new MutationObserver(showPath).observe(link, {childList: true, characterData: true, subtree: true});
	};

	const addButtons = (all_li, items, current_id) => {
		const index = items.findIndex((li) => li.dataset.dashboardid === current_id);

		if (index === -1) {
			return;
		}

		const nav = document.createElement('div');

		nav.className = 'dm-nav';
		nav.appendChild(button('zi-chevron-left', 'Previous dashboard', items[index - 1]));
		nav.appendChild(button('zi-chevron-right', 'Next dashboard', items[index + 1]));

		all_li.classList.add('dm-nav-item');
		all_li.appendChild(nav);
	};

	const button = (icon, label, target) => {
		const btn = document.createElement('button');

		btn.type = 'button';
		btn.className = `btn-icon ${icon} btn-small`;

		if (target === undefined) {
			btn.disabled = true;
			btn.title = label;
		}
		else {
			const href = target.querySelector(':scope > a').getAttribute('href');

			btn.title = `${label}: ${target.dataset.name}`;
			btn.addEventListener('click', () => {
				window.location.href = href;
			});
		}

		return btn;
	};

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	}
	else {
		init();
	}
})();
