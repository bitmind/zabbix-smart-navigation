/*
 * Dashboard menu, page scripts.
 *
 * - dashboard.view: previous / next buttons in the navigation line ("All dashboards < > [Name]"). The order is the
 *   order of the dashboards in the main menu (li[data-dashboardid], built by Module.php), so the buttons follow
 *   exactly what the menu shows. Disabled while the dashboard is edited.
 * - dashboard.list: action menu of each dashboard (the native menu of the dashboard page), Owner and Sharing columns,
 *   inline rename on the dashboards the user can edit (actions dashboardmenu.list / dashboardmenu.update).
 *
 * Nothing happens in kiosk mode (no navigation line, no menu) or when the module menu is not there.
 *
 * ASCII only (non-ASCII as \uXXXX): module assets may be served without charset.
 */
(() => {
	'use strict';

	const ACTION = new URLSearchParams(window.location.search).get('action');

	if (ACTION !== 'dashboard.view' && ACTION !== 'dashboard.list') {
		return;
	}

	const dashboardId = (link) => new URL(link.href, window.location.href).searchParams.get('dashboardid');

	/* ---------------------------------------------------------------------------------------------------------------
	 * dashboard.view: previous / next.
	 */

	const initView = () => {
		const link = document.getElementById('dashboard-direct-link');
		const items = [...document.querySelectorAll('#dashboard li[data-dashboardid]')];

		if (link === null || items.length === 0) {
			return;
		}

		const name_li = link.closest('li');
		const all_li = name_li !== null ? name_li.previousElementSibling : null;
		const index = items.findIndex((li) => li.dataset.dashboardid === dashboardId(link));

		if (all_li === null || index === -1) {
			return;
		}

		const nav = document.createElement('div');
		const buttons = [
			navButton('zi-chevron-left', 'Previous dashboard', items[index - 1]),
			navButton('zi-chevron-right', 'Next dashboard', items[index + 1])
		];

		nav.className = 'dm-nav';
		nav.append(...buttons);
		all_li.classList.add('dm-nav-item');
		all_li.appendChild(nav);

		// Edit mode: CDashboard sets "dashboard-is-edit-mode" on its container (leaving the page would lose changes).
		const dashboard = document.querySelector('.dashboard');

		if (dashboard !== null) {
			const update = () => {
				const editing = dashboard.classList.contains('dashboard-is-edit-mode');

				for (const button of buttons) {
					button.disabled = editing || button.dataset.target === undefined;
				}
			};

			update();
			new MutationObserver(update).observe(dashboard, {attributes: true, attributeFilter: ['class']});
		}
	};

	const navButton = (icon, label, target) => {
		// Same classes as the arrows of the time selector.
		const button = document.createElement('button');

		button.type = 'button';
		button.className = `btn-icon ${icon}`;
		button.setAttribute('aria-label', label);

		if (target === undefined) {
			button.disabled = true;
			button.title = label;
		}
		else {
			button.dataset.target = target.querySelector(':scope > a').getAttribute('href');
			button.title = `${label}: ${target.dataset.name}`;
			button.addEventListener('click', () => {
				window.location.href = button.dataset.target;
			});
		}

		return button;
	};

	/* ---------------------------------------------------------------------------------------------------------------
	 * dashboard.list: action menu, owner, sharing, rename.
	 */

	const SHARE_DIALOGUE = 'dashboard_share_edit';
	const PROPERTIES_DIALOGUE = 'dashboard_properties';

	const initList = () => {
		const table = document.querySelector('table.dashboard-list');

		if (table === null || table.tHead === null || table.tBodies.length === 0) {
			return;
		}

		const header = [...table.tHead.rows[0].cells];

		// Native header: checkbox, Name (colspan 2: name and tags).
		if (header.length !== 2) {
			return;
		}

		// Data rows: checkbox, name, tags ("My", "Shared"). The "No data found" row has one cell.
		const rows = [...table.tBodies[0].rows]
			.filter((row) => row.cells.length === 3 && row.cells[1].querySelector('a') !== null)
			.map((row) => {
				const cell = row.cells[1];
				const link = cell.querySelector('a');

				return {cell, link, id: dashboardId(link), name: link.textContent};
			});

		if (rows.length === 0) {
			return;
		}

		// Columns: checkbox, action menu, Name, Owner, Sharing (with the native tags).
		header[1].colSpan = 1;
		header[1].before(element('th', 'cell-width'));
		header[1].after(element('th', '', 'Owner'), element('th', '', 'Sharing'));
		table.tHead.rows[0].lastElementChild.colSpan = 2;

		for (const item of rows) {
			item.menu = element('td', 'dm-menu');
			item.owner = element('td', 'dm-owner');
			item.sharing = element('td', 'dm-sharing');

			item.cell.before(item.menu);
			item.cell.after(item.owner, item.sharing);
		}

		table.classList.add('dm-list');
		loadListData(rows);

		// The native sharing dialogue does not reload the page: read the list data again when it closes.
		// The dialogue is in the body on 7.0, in a container on 8.0 (subtree).
		const dialogue = `[data-dialogueid="${SHARE_DIALOGUE}"]`;

		new MutationObserver((mutations) => {
			const closed = mutations.some((mutation) => [...mutation.removedNodes].some((node) =>
				node instanceof Element && (node.matches(dialogue) || node.querySelector(dialogue) !== null)
			));

			if (closed) {
				loadListData(rows);
			}
		}).observe(document.body, {childList: true, subtree: true});
	};

	const element = (tag, class_name = '', text = '') => {
		const node = document.createElement(tag);

		node.className = class_name;
		node.textContent = text;

		return node;
	};

	const loadListData = (rows) => {
		const url = new URL('zabbix.php', window.location.href);
		const body = new URLSearchParams();

		url.searchParams.set('action', 'dashboardmenu.list');

		// POST: the list can have many rows.
		for (const item of rows) {
			body.append('dashboardids[]', item.id);
		}

		fetch(url.toString(), {
			method: 'POST',
			credentials: 'same-origin',
			headers: {'Accept': 'application/json'},
			body
		})
			.then((response) => response.json())
			.then((data) => {
				if (data.dashboards === undefined) {
					return;
				}

				loadCalendar(data);

				for (const item of rows) {
					const dashboard = data.dashboards[item.id];

					if (dashboard === undefined) {
						continue;
					}

					item.owner.textContent = dashboard.owner;
					showSharing(item.sharing, dashboard);
					showMenu(item, dashboard, data.update);

					if (data.update && dashboard.editable && item.rename === undefined) {
						addRename(item, data.update);
					}
				}
			})
			.catch(() => {
				// Not JSON (session expired, no access): the list stays as it is, without the added data.
			});
	};

	// The native menu of the dashboard page, with "Properties" first and without "Create new".
	const menuSections = (item, dashboard, update, trigger) => {
		const sections = getMenuPopupDashboard(dashboard.menu.data, trigger);

		for (const section of sections) {
			section.items = section.items.filter((entry) => !entry.url
				|| new URL(entry.url, window.location.href).searchParams.get('new') !== '1'
			);
		}

		if (update && sections.length > 0) {
			sections[0].items.unshift({
				label: 'Properties',
				clickCallback: function() {
					jQuery(this).closest('.menu-popup').menuPopup('close', null);
					editProperties(item, dashboard.properties, update, trigger);
				},
				disabled: !dashboard.editable
			});
		}

		return sections.filter((section) => section.items.length > 0);
	};

	const showMenu = (item, dashboard, update) => {
		if (dashboard.menu === null || typeof getMenuPopupDashboard !== 'function') {
			return;
		}

		const button = element('button', 'btn-icon zi-more');

		button.type = 'button';
		button.title = 'Actions';
		button.setAttribute('aria-label', 'Actions');
		button.setAttribute('aria-haspopup', 'true');
		button.disabled = menuSections(item, dashboard, update, button).length === 0;

		jQuery(button).on('click', (e) => {
			jQuery('.menu-popup-top').menuPopup('close', null, false);
			jQuery(button).menuPopup(menuSections(item, dashboard, update, button), e);

			return false;
		});

		item.menu.replaceChildren(button);
	};

	/*
	 * Native properties dialogue. Its Apply button calls ZABBIX.Dashboard.applyProperties(), an object of the dashboard
	 * page: here the changes are saved at once.
	 */
	const editProperties = (item, properties, update, trigger_element) => {
		ZABBIX.Dashboard = {applyProperties: () => applyProperties(item, update)};

		PopUp('dashboard.properties.edit', properties, {
			dialogueid: PROPERTIES_DIALOGUE,
			dialogue_class: 'modal-popup-generic',
			trigger_element
		});
	};

	const applyProperties = (item, update) => {
		const overlay = overlays_stack.getById(PROPERTIES_DIALOGUE);
		const form = overlay.$dialogue.$body[0].querySelector('form');
		const fields = getFormFields(form);

		overlay.setLoading();

		const fail = (messages) => {
			for (const node of [...form.parentNode.children]) {
				if (node.matches('.msg-good, .msg-bad, .msg-warning')) {
					node.remove();
				}
			}

			form.before(makeMessageBox('bad', messages, 'Failed to update dashboard properties.')[0]);
			overlay.unsetLoading();
		};

		saveDashboard(update, {
			dashboardid: item.id,
			userid: fields.userid || '',
			name: fields.name.trim(),
			display_period: fields.display_period,
			auto_start: fields.auto_start === '1' ? '1' : '0'
		}, fail);
	};

	// Saves and reloads the page (order and main menu follow the new name).
	const saveDashboard = (update, fields, fail) => {
		const url = new URL('zabbix.php', window.location.href);

		url.searchParams.set('action', update.action);

		fetch(url.toString(), {
			method: 'POST',
			credentials: 'same-origin',
			headers: {'Accept': 'application/json'},
			body: new URLSearchParams({...fields, [update.token_name]: update.token})
		})
			.then((response) => response.json())
			.then((data) => {
				if (data.success) {
					window.location.reload();
				}
				else {
					fail(data.error || []);
				}
			})
			.catch(() => fail([]));
	};

	// The "Create new report" form has date selectors: on 7.0 the calendar script is loaded only by some pages.
	const loadCalendar = (data) => {
		if (!data.calendar || typeof window.toggleCalendar === 'function' || loadCalendar.done) {
			return;
		}

		const loader = document.querySelector('script[src*="jsLoader.php"]');

		if (loader === null) {
			return;
		}

		const params = new URL(loader.src).searchParams;
		const url = new URL('jsLoader.php', window.location.href);

		for (const name of ['ver', 'lang']) {
			if (params.has(name)) {
				url.searchParams.set(name, params.get(name));
			}
		}

		url.searchParams.append('files[]', 'class.calendar.js');

		const script = document.createElement('script');

		script.src = url.toString();
		document.head.appendChild(script);
		loadCalendar.done = true;
	};

	// "Public, 1 user group, 2 users" ("Private" is not written), the names in the native hint box.
	const showSharing = (cell, dashboard) => {
		const count = (list, label) => list.length > 0 ? [`${list.length} ${label}${list.length === 1 ? '' : 's'}`] : [];
		const parts = [
			...(dashboard.public ? ['Public'] : []),
			...count(dashboard.user_groups, 'user group'),
			...count(dashboard.users, 'user')
		];

		cell.replaceChildren();

		if (parts.length === 0) {
			return;
		}

		const label = element('span', 'dm-sharing-label', parts.join(', '));
		const hint = element('div', 'dm-sharing-hint');

		const addList = (title, list) => {
			if (list.length === 0) {
				return;
			}

			const ul = document.createElement('ul');

			for (const {name, read_write} of list) {
				ul.appendChild(element('li', '', `${name} (${read_write ? 'Read-write' : 'Read-only'})`));
			}

			hint.append(element('strong', '', title), ul);
		};

		if (dashboard.public) {
			const ul = document.createElement('ul');

			ul.appendChild(element('li', '', 'All users (Read-only)'));
			hint.append(element('strong', '', 'Public'), ul);
		}

		addList('User groups', dashboard.user_groups);
		addList('Users', dashboard.users);

		// The hint box takes HTML: serialized from nodes built with textContent, so the names are escaped.
		label.dataset.hintbox = '1';
		label.dataset.hintboxContents = hint.outerHTML;	// 7.0
		label.dataset.hintboxHtml = hint.outerHTML;		// 8.0
		label.dataset.hintboxStatic = '1';
		label.tabIndex = 0;

		cell.appendChild(label);
	};

	// Text cursor in a field (the usual "rename" icon, not in the Zabbix icon font).
	const renameIcon = () => {
		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');

		svg.setAttribute('viewBox', '0 0 16 16');
		svg.setAttribute('aria-hidden', 'true');
		path.setAttribute('d', 'M6.5 4.5h-5v7h5M11.5 4.5h3v7h-3M7 1.5h1a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H7'
			+ 'M11 1.5h-1a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h1'
		);
		svg.appendChild(path);

		return svg;
	};

	const addRename = (item, update) => {
		const button = element('button', 'btn-icon dm-rename');

		button.type = 'button';
		button.title = 'Rename';
		button.setAttribute('aria-label', 'Rename');
		button.appendChild(renameIcon());
		button.addEventListener('click', () => startRename(item, update));

		item.rename = button;
		item.link.after(button);
	};

	const startRename = (item, update) => {
		const box = item.link.parentNode;
		const input = document.createElement('input');

		input.type = 'text';
		input.className = 'dm-rename-input';
		input.value = item.name;
		input.maxLength = 255;

		box.hidden = true;
		item.cell.appendChild(input);
		input.focus();
		input.select();

		let busy = false;

		const stop = () => {
			input.remove();
			box.hidden = false;
		};

		const fail = (messages) => {
			showError(messages);
			busy = false;
			input.disabled = false;
			input.focus();
		};

		const save = () => {
			const name = input.value;

			if (busy) {
				return;
			}

			if (name === item.name || name.trim() === '') {
				stop();

				return;
			}

			busy = true;
			input.disabled = true;

			saveDashboard(update, {dashboardid: item.id, name}, fail);
		};

		input.addEventListener('keydown', (e) => {
			if (e.key === 'Enter') {
				e.preventDefault();
				save();
			}
			else if (e.key === 'Escape') {
				e.preventDefault();
				stop();
			}
		});

		input.addEventListener('blur', () => {
			if (!busy) {
				stop();
			}
		});
	};

	const showError = (messages) => {
		const title = 'Cannot rename dashboard';

		if (typeof makeMessageBox === 'function' && typeof addMessage === 'function') {
			if (typeof clearMessages === 'function') {
				clearMessages();
			}

			addMessage(makeMessageBox('bad', messages, title));
		}
		else {
			window.alert([title, ...messages].join('\n'));
		}
	};

	const init = ACTION === 'dashboard.view' ? initView : initList;

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	}
	else {
		init();
	}
})();
