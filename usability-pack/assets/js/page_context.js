/*
 * page_context: name of the host or template, after its icon, in the title of its configuration pages ("Items (icon) Zabbix
 * server"); in the dialogs of hosts, templates and their objects, the name of the object and, below, its host or template
 * (address and groups for hosts and templates); only the icon in the lists.
 *
 * Pages: from the native navigation under the title. Dialogs, opened from any page: from the server.
 * The names are user data: text nodes only.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	/*
	 * Forms of the dialogs (7.0 and 8.0): field with the id => parameter of the request (the first field with a value is
	 * used), icon of the object, fields of its name (the first one not empty), own: the object is the host or template.
	 */
	const FORMS = [
		{form: '#item-form', fields: {hostid: 'hostid', itemid: 'itemid'}, icon: 'item', names: ['name']},
		{form: 'form[name="trigger_edit_form"]', fields: {hostid: 'hostid', triggerid: 'triggerid'}, icon: 'trigger',
			names: ['name']
		},
		{form: 'form[name="graph_edit_form"]', fields: {hostid: 'hostid', graphid: 'graphid'}, icon: 'graph', names: ['name']},
		{form: '#lldrule-form, #lldrule-prototype-form', fields: {hostid: 'hostid', itemid: 'itemid'}, icon: 'discovery',
			names: ['name']
		},
		{form: '#host-form', fields: {hostid: 'hostid'}, icon: 'host', names: ['visiblename', 'host'], own: true},
		{form: '#templates-form', fields: {templateid: 'hostid'}, icon: 'template', names: ['visiblename', 'template_name'],
			own: true
		},
		// hostid is the host prototype.
		{form: '#host-prototype-form', fields: {parent_discoveryid: 'itemid'}, icon: 'host', names: ['name', 'host']}
	];

	// Parameters => {name, template, address, groups}; null = requested.
	const hosts = new Map();

	up.onChange(() => {
		updateList();
		updatePage();
		updateDialogs();
	});

	// Lists of hosts, templates and groups: only the icon.
	function updateList() {
		const title = document.getElementById('page-title-general');

		if (title && up.page && up.page.title_icon && !title.querySelector('.up-title-icon')) {
			up.addIcon(title, up.page.title_icon).classList.add('up-title-icon');
		}
	}

	function updatePage() {
		const title = document.getElementById('page-title-general');
		const navigation = document.querySelector('.header-navigation');

		if (!title || !navigation) {
			return;
		}

		// "All hosts" / name.
		const breadcrumbs = navigation.querySelectorAll('.breadcrumbs li');
		const list_link = breadcrumbs.length > 1 ? breadcrumbs[0].querySelector('a') : null;
		const list = list_link ? /[?&]action=(host|template)\.list(&|$)/.exec(list_link.getAttribute('href')) : null;

		// Not the other pages with a navigation (dashboards, maps).
		if (list) {
			const name = (breadcrumbs[1].querySelector('a, span') || breadcrumbs[1]).textContent.trim();

			addContext(title, name, list[1] === 'template');
		}
	}

	function updateDialogs() {
		for (const {form: selector, fields, ...object} of FORMS) {
			for (const form of document.querySelectorAll(selector)) {
				const dialog = form.closest('.overlay-dialogue');
				const title = dialog ? dialog.querySelector('.overlay-dialogue-header h4') : null;
				const params = title ? getParams(form, fields) : null;

				// New object, or the dialog became one (Clone): native title.
				if (params === null) {
					if (title && title.classList.contains('up-title-stacked')) {
						title.classList.remove('up-title-stacked');
						title.querySelectorAll('.up-title-name, .up-title-sub').forEach((node) => node.remove());
						delete title.dataset.upDialog;
					}

					continue;
				}

				if (!hosts.has(params)) {
					load(params);
				}

				const host = hosts.get(params);

				if (host) {
					addDialogContext(title, form, object, host);
				}
			}
		}
	}

	function getParams(form, fields) {
		for (const [field, param] of Object.entries(fields)) {
			const input = form.querySelector('input[name="' + field + '"]');

			if (input && Number(input.value) > 0) {
				return new URLSearchParams({[param]: input.value}).toString();
			}
		}

		// The form of the templates has no id in 7.0.
		if ('templateid' in fields && window.template_edit_popup && Number(window.template_edit_popup.templateid) > 0) {
			return new URLSearchParams({hostid: window.template_edit_popup.templateid}).toString();
		}

		return null;
	}

	function load(params) {
		hosts.set(params, null);

		fetch('zabbix.php?action=usabilitypack.formhost', {method: 'POST', body: new URLSearchParams(params)})
			.then((response) => response.json())
			.then((data) => {
				if (data.error) {
					throw new Error(typeof data.error === 'string' ? data.error : (data.error.title || 'Error'));
				}

				hosts.set(params, data.host);
				updateDialogs();
			})
			.catch((error) => console.warn('[usability-pack]', error));
	}

	/*
	 * Title of a dialog on three lines: the native one (kind of object) small, the name of the object after its icon, then,
	 * smaller, its host or template; for hosts and templates their address and groups. The name is the one of the form when
	 * it was opened (or cloned).
	 */
	function addDialogContext(title, form, {icon, names, own}, host) {
		const name = names.map((field) => form.querySelector('input[name="' + field + '"]'))
			.map((input) => input ? input.value.trim() : '')
			.find((value) => value !== '') || '';
		const details = own
			? [host.address, host.groups.join(', ')].filter((part) => part !== '').join(' \u2022 ')
			: host.name;
		const key = [name, details].join('\n');

		if (title.dataset.upDialog === key && title.querySelector('.up-title-sub')) {
			return;
		}

		title.querySelectorAll('.up-title-context, .up-title-name, .up-title-sub').forEach((node) => node.remove());
		title.dataset.upDialog = key;

		const kind = title.textContent.trim();

		if (!title.classList.contains('up-title-stacked')) {
			const style = window.getComputedStyle(title);

			title.style.setProperty('--up-title-color', style.color);
			title.style.setProperty('--up-title-size', style.fontSize);
			title.classList.add('up-title-stacked');
		}

		if (name !== '') {
			const line = document.createElement('span');

			line.className = 'up-title-name';
			line.textContent = name;
			title.append(line);
			up.addIcon(line, icon).classList.add('up-title-icon');
		}

		if (details !== '') {
			const sub = document.createElement('span');

			sub.className = 'up-title-sub';

			if (own) {
				// Address, then the groups after their icon.
				const groups = document.createElement('span');

				groups.textContent = host.groups.join(', ');
				sub.append(...(host.address !== '' ? [host.address] : []),
					...(host.address !== '' && host.groups.length ? [' \u2022 '] : []),
					...(host.groups.length ? [groups] : [])
				);

				if (host.groups.length) {
					up.addIcon(groups, host.template ? 'template-group' : 'host-group').classList.add('up-title-icon');
				}
			}
			else {
				const text = document.createElement('span');

				text.textContent = details;
				sub.append(text);
				up.addIcon(text, host.template ? 'template' : 'host').classList.add('up-title-icon');
			}

			title.append(sub);
		}

		title.title = [kind, name, details].filter((part) => part !== '').join('\n');
	}

	// Again when the native code changes the title (Clone in a dialog).
	function addContext(title, name, is_template) {
		const old_context = title.querySelector('.up-title-context');

		if (old_context) {
			if (old_context.textContent === name) {
				return;
			}

			old_context.remove();
		}

		const context = document.createElement('span');

		context.className = 'up-title-context';
		context.textContent = name;

		title.title = title.textContent.trim() + ': ' + name;
		title.append(context);
		up.addIcon(context, is_template ? 'template' : 'host').classList.add('up-title-icon');
	}
})();
