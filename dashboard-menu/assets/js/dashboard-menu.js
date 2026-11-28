/*
 * Dashboard menu, page scripts.
 *
 * - dashboard.view: previous / next buttons in the navigation line ("All dashboards < > [Name]"). The order is the
 *   order of the dashboards in the main menu (li[data-dashboardid], built by Module.php), so the buttons follow
 *   exactly what the menu shows. Disabled while the dashboard is edited.
 * - dashboard.list: the name is split into aligned columns (menu, submenu, name; a column is there only when a
 *   dashboard of the page uses it), an Owner column and an inline rename button on the dashboards the user can edit
 *   (actions dashboardmenu.list / dashboardmenu.rename).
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
	 * dashboard.list: name columns, owner, rename.
	 */

	const initList = () => {
		const table = document.querySelector('table.dashboard-list');

		if (table === null || table.tHead === null || table.tBodies.length === 0) {
			return;
		}

		// Data rows: checkbox, name, tags ("My", "Shared"). The "No data found" row has one cell.
		const rows = [...table.tBodies[0].rows]
			.filter((row) => row.cells.length === 3 && row.cells[1].querySelector('a') !== null)
			.map((row) => {
				const link = row.cells[1].querySelector('a');

				return {
					row,
					link,
					id: dashboardId(link),
					name: link.textContent,
					parts: splitName(link.textContent),
					checkbox: row.cells[0].querySelector('input[type="checkbox"]')
				};
			});

		if (rows.length === 0) {
			return;
		}

		const levels = Math.max(...rows.map((item) => item.parts.length - 1));
		const header = [...table.tHead.rows[0].cells];

		// Native header: checkbox, Name (colspan 2: name and tags). The menu columns have no header of their own.
		if (header.length !== 2) {
			return;
		}

		header[1].colSpan = levels + 1;

		const owner_header = document.createElement('th');

		owner_header.textContent = 'Owner';
		owner_header.colSpan = 2;
		header[1].after(owner_header);

		for (const item of rows) {
			const name_cell = item.row.cells[1];

			for (let level = 0; level < levels; level++) {
				const cell = document.createElement('td');

				cell.className = 'dm-level';

				if (level < item.parts.length - 1) {
					// A block in the cell: a table cell alone cannot be cut with an ellipsis.
					const label = document.createElement('span');

					label.className = 'grey';
					label.textContent = item.parts[level];
					label.title = item.parts[level];
					cell.appendChild(label);
				}

				name_cell.before(cell);
			}

			item.link.textContent = item.parts[item.parts.length - 1];
			item.link.title = item.name;
			item.cell = name_cell;

			const owner = document.createElement('td');

			owner.className = 'dm-owner';
			name_cell.after(owner);
			item.owner = owner;
		}

		table.classList.add('dm-list');
		loadListData(rows);
	};

	const loadListData = (rows) => {
		const url = new URL('zabbix.php', window.location.href);

		url.searchParams.set('action', 'dashboardmenu.list');

		for (const item of rows) {
			url.searchParams.append('dashboardids[]', item.id);
		}

		fetch(url.toString(), {credentials: 'same-origin', headers: {'Accept': 'application/json'}})
			.then((response) => response.json())
			.then((data) => {
				if (data.owners === undefined) {
					return;
				}

				for (const item of rows) {
					if (data.owners[item.id] !== undefined) {
						item.owner.textContent = data.owners[item.id];
					}

					// The checkbox is enabled only on the dashboards the user can edit.
					if (data.rename && item.checkbox !== null && !item.checkbox.disabled) {
						addRename(item, data.rename);
					}
				}
			})
			.catch(() => {
				// Not JSON (session expired, no access): the list stays as it is, without owners.
			});
	};

	const addRename = (item, rename) => {
		const button = document.createElement('button');

		button.type = 'button';
		button.className = 'btn-icon zi-pencil dm-rename';
		button.title = 'Rename';
		button.setAttribute('aria-label', 'Rename');
		button.addEventListener('click', () => startRename(item, rename));

		item.link.after(button);
	};

	const startRename = (item, rename) => {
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

			const body = new URLSearchParams();

			body.set('dashboardid', item.id);
			body.set('name', name);
			body.set(rename.token_name, rename.token);

			const url = new URL('zabbix.php', window.location.href);

			url.searchParams.set('action', rename.action);

			fetch(url.toString(), {
				method: 'POST',
				credentials: 'same-origin',
				headers: {'Accept': 'application/json'},
				body
			})
				.then((response) => response.json())
				.then((data) => {
					if (data.success) {
						// Reload: order, columns and main menu follow the new name.
						window.location.reload();
					}
					else {
						fail(data.error || []);
					}
				})
				.catch(() => fail([]));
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
