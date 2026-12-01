/*
 * form_audit_log: last tab of the configuration forms that have tabs: links to the audit log of the object.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	// Forms of 7.0 and 8.0: resource of the audit log (of the prototype), field with the id; popup = native object with that field.
	const FORMS = [
		{form: '#host-form', resource: 4, field: 'hostid'},
		{form: '#templates-form', resource: 30, field: 'templateid', popup: 'template_edit_popup'},
		{form: '#item-form', resource: 15, prototype: 36, field: 'itemid'},
		{form: 'form[name="trigger_edit_form"]', resource: 13, prototype: 31, field: 'triggerid'},
		{form: 'form[name="graph_edit_form"], form[name="graphForm"]', resource: 6, prototype: 35, field: 'graphid'},
		{form: '#lldrule-form, #host-discovery-form, #lldrule-prototype-form', resource: 52, prototype: 56, field: 'itemid'},
		{form: '#host-prototype-form', resource: 37, field: 'hostid'},
		{form: '#action-form', resource: 5, field: 'actionid'},
		{form: '#media-type-form', resource: 3, field: 'mediatypeid'},
		{form: '#service-form', resource: 18, field: 'serviceid', popup: 'service_edit_popup'},
		{form: '#sla-form', resource: 48, field: 'slaid', popup: 'sla_edit_popup'},
		{form: '#proxy-form', resource: 26, field: 'proxyid', popup: 'proxy_edit_popup'},
		// Pages.
		{form: '#user-form', resource: 0, field: 'userid'},
		{form: '#user-group-form', resource: 11, field: 'usrgrpid'},
		{form: '#webscenario-form', resource: 22, field: 'httptestid'},
		{form: '#sysmap-form', resource: 19, field: 'sysmapid'}
	];

	const PERIODS = {'Last day': 'now-1d', 'Last week': 'now-1w', 'Last month': 'now-1M', 'Last year': 'now-1y'};

	let number = 0;

	up.onChange(updateForms);
	document.addEventListener('DOMContentLoaded', updateForms);

	function updateForms() {
		// Pages: not while they are loading, the panels are not there yet. Only for the users who can open the audit log.
		if (document.readyState === 'loading' || !document.querySelector('a[href*="action=auditlog.list"]')) {
			return;
		}

		for (const {form: selector, ...type} of FORMS) {
			for (const form of document.querySelectorAll(selector)) {
				const tabs = form.querySelector('.tabs-nav');

				if (tabs) {
					update(form, tabs, type);
				}
			}
		}
	}

	// Also when the form becomes the one of a new object (Clone).
	function update(form, tabs, type) {
		const id = isNew(form) ? null : objectId(form, type);
		const item = tabs.querySelector('.up-form-audit-log');

		if (item ? item.dataset.id === id : id === null) {
			return;
		}

		if (item) {
			document.getElementById(item.querySelector('a').hash.substring(1)).remove();
			item.remove();
		}

		if (id !== null) {
			addTab(tabs, isPrototype(form) && type.prototype ? type.prototype : type.resource, id);
		}

		// Native tabs (jQuery UI): nothing to do if they are not there yet.
		const container = window.jQuery(tabs.parentNode);

		if (container.tabs('instance')) {
			container.tabs('refresh');
		}
	}

	// After Clone some dialogs keep the id in the form: they have "Add" instead of "Update".
	function isNew(form) {
		const dialog = form.closest('.overlay-dialogue');

		// Page of a map.
		if (form.querySelector('input[name="form"][value="clone"]')) {
			return true;
		}

		return dialog !== null && [...dialog.querySelectorAll('.overlay-dialogue-footer button')]
			.some((button) => button.textContent.trim() === up.text('Add'));
	}

	function objectId(form, {field, popup}) {
		const object = popup ? window[popup] : null;
		const input = form.querySelector('input[name="' + field + '"]');
		const id = object && field in object ? object[field] : (input ? input.value : null);

		return Number(id) > 0 ? String(id) : null;
	}

	function isPrototype(form) {
		return form.id.includes('prototype') || form.querySelector('input[name="parent_discoveryid"]') !== null;
	}

	function addTab(tabs, resource, id) {
		const items = [...tabs.children].filter((item) => item.querySelector('a[href^="#"]'));
		const [first_panel, last_panel] = [items[0], items[items.length - 1]]
			.map((item) => document.getElementById(item.querySelector('a').hash.substring(1)));
		const panel = document.createElement('div');
		const item = document.createElement('li');
		const link = document.createElement('a');

		panel.id = 'up-audit-log-' + (++number);
		panel.style.display = 'none';
		panel.append(drawFields(first_panel.querySelector('.form-grid') !== null, drawLinks(resource, id)));

		link.id = 'tab_' + panel.id;
		link.href = '#' + panel.id;
		link.textContent = up.text('Audit log');

		item.className = 'up-form-audit-log';
		item.dataset.id = id;
		item.append(link);

		items[items.length - 1].after(item);
		last_panel.after(panel);
	}

	// The two native layouts.
	function drawFields(is_grid, links) {
		const label = document.createElement('label');

		label.textContent = up.text('Show audit log for');

		return is_grid
			? element('div', 'form-grid', label, element('div', 'form-field', links))
			: element('ul', 'table-forms', element('li', '',
				element('div', 'table-forms-td-left', label),
				element('div', 'table-forms-td-right', links)
			));
	}

	function drawLinks(resource, id) {
		return element('ul', 'up-audit-log-links', ...Object.entries(PERIODS).map(([name, from]) => {
			const link = document.createElement('a');

			link.href = 'zabbix.php?' + new URLSearchParams({
				action: 'auditlog.list',
				filter_set: 1,
				filter_resourcetype: resource,
				filter_resourceid: id,
				from,
				to: 'now'
			});
			link.textContent = up.text(name);

			return element('li', '', link);
		}));
	}

	function element(tag, class_name, ...children) {
		const node = document.createElement(tag);

		node.className = class_name;
		node.append(...children);

		return node;
	}
})();
