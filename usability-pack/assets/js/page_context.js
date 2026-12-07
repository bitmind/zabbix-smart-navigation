/*
 * page_context: name of the host or template, after its icon, in the title of its configuration pages ("Items (icon) Zabbix server")
 * and of the dialogs of their objects, host and template included; only the icon in the lists.
 *
 * Pages: from the native navigation under the title. Dialogs, opened from any page: from the server.
 * The names are user data: text nodes only.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	// Forms of the dialogs (7.0 and 8.0): field with the id => parameter of the request. The first field with a value is used.
	const FORMS = [
		{form: '#item-form', fields: {hostid: 'hostid', itemid: 'itemid'}, item: true},
		{form: 'form[name="trigger_edit_form"]', fields: {hostid: 'hostid', triggerid: 'triggerid'}},
		{form: 'form[name="graph_edit_form"]', fields: {hostid: 'hostid', graphid: 'graphid'}},
		{form: '#lldrule-form, #lldrule-prototype-form', fields: {hostid: 'hostid', itemid: 'itemid'}},
		{form: '#host-form', fields: {hostid: 'hostid'}},
		{form: '#templates-form', fields: {templateid: 'hostid'}},
		// hostid is the host prototype.
		{form: '#host-prototype-form', fields: {parent_discoveryid: 'itemid'}}
	];

	// Parameters => {name, template}; null = requested.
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
		for (const {form: selector, fields, item} of FORMS) {
			for (const form of document.querySelectorAll(selector)) {
				const dialog = form.closest('.overlay-dialogue');
				const title = dialog ? dialog.querySelector('.overlay-dialogue-header h4') : null;
				const params = title ? getParams(form, fields) : null;

				if (params === null) {
					continue;
				}

				if (!hosts.has(params)) {
					load(params);
				}

				const host = hosts.get(params);

				if (host && item) {
					addItemContext(title, form, host);
				}
				else if (host) {
					addContext(title, host.name, host.template);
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
	 * Items: "Item (icon) name", then on a smaller line "(icon) host <bullet> type". Name and type as the form had them when
	 * it was opened (or cloned).
	 */
	function addItemContext(title, form, host) {
		const name_input = form.querySelector('input[name="name"]');
		const type_field = form.querySelector('z-select[name="type"], select[name="type"]');
		const type_option = type_field && type_field.matches('select') ? type_field.selectedOptions[0] : null;
		const type = type_field
			? ((type_option || type_field.querySelector('button') || {textContent: ''}).textContent || '').trim()
			: '';
		const name = name_input ? name_input.value.trim() : '';
		const key = [name, host.name, type].join('\n');

		if (title.dataset.upItem === key && title.querySelector('.up-title-sub')) {
			return;
		}

		title.querySelectorAll('.up-title-context, .up-title-sub').forEach((node) => node.remove());
		title.dataset.upItem = key;

		const base = title.textContent.trim();

		if (name !== '') {
			const context = document.createElement('span');

			context.className = 'up-title-context';
			context.textContent = name;
			title.append(context);
			up.addIcon(context, 'item').classList.add('up-title-icon');
		}

		const sub = document.createElement('span');
		const host_name = document.createElement('span');

		sub.className = 'up-title-sub';
		host_name.textContent = host.name;
		sub.append(host_name, ...(type !== '' ? [' \u2022 ' + type] : []));
		up.addIcon(host_name, host.template ? 'template' : 'host').classList.add('up-title-icon');
		title.append(sub);
		title.title = base + (name !== '' ? ': ' + name : '') + '\n' + host.name + (type !== '' ? ' \u2022 ' + type : '');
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
