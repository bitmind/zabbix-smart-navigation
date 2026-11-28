/*
 * Dashboard menu: previous / next buttons in the navigation line of a dashboard ("All dashboards < > [Name]").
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
