/*
 * form_status: status of the object at the right of the tabs of its configuration form (dialog or page): interfaces and discovery
 * of a host; not supported, unknown, not discovered anymore for items, triggers, discovery rules and graphs.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	// Forms of 7.0 and 8.0, field of the form with the id of the object.
	const FORMS = [
		{form: '#host-form', type: 'host', field: 'hostid'},
		{form: '#item-form', type: 'item', field: 'itemid'},
		{form: 'form[name="trigger_edit_form"]', type: 'trigger', field: 'triggerid'},
		{form: '#lldrule-form, #host-discovery-form', type: 'lldrule', field: 'itemid'},
		{form: 'form[name="graph_edit_form"], form[name="graphForm"]', type: 'graph', field: 'graphid'}
	];

	up.onChange(() => {
		for (const {form: selector, type, field} of FORMS) {
			for (const form of document.querySelectorAll(selector)) {
				const tabs = form.querySelector('.tabs-nav');

				if (!tabs || tabs.classList.contains('up-form-tabs')) {
					continue;
				}

				const input = form.querySelector('input[name="' + field + '"]');

				tabs.classList.add('up-form-tabs');

				// Not for a new object.
				if (input && Number(input.value) > 0) {
					load(tabs, type, input.value);
				}
			}
		}
	});

	function load(tabs, type, id) {
		fetch('zabbix.php?action=usabilitypack.formstatus', {
			method: 'POST',
			body: new URLSearchParams({type, id})
		})
			.then((response) => response.json())
			.then((data) => {
				if (data.error) {
					throw new Error(typeof data.error === 'string' ? data.error : (data.error.title || 'Error'));
				}

				if (data.html !== '' && tabs.isConnected) {
					const item = document.createElement('li');

					item.className = 'up-form-status';
					item.setAttribute('role', 'presentation');
					// Native HTML.
					item.innerHTML = data.html;
					tabs.append(item);
				}
			})
			.catch((error) => console.warn('[usability-pack]', error));
	}
})();
