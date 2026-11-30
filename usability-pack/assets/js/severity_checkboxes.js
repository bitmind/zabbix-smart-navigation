/*
 * severity_checkboxes: the severities of the filter as colored checkboxes on one row, with the name in the tooltip.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;
	const field = up.page ? up.page.fields.find(({prefix}) => prefix === 'severities[') : null;

	if (!field) {
		return;
	}

	// Severities 0-5: theme classes, the colors are read from the page (they can be customized).
	const CLASSES = ['na-bg', 'info-bg', 'warning-bg', 'average-bg', 'high-bg', 'disaster-bg'];

	up.onChange(() => {
		for (const form of up.filterForms()) {
			const list = up.fieldNode(form, field);

			if (list && !list.classList.contains('up-severities')) {
				list.classList.add('up-severities');
				list.querySelectorAll('input[type="checkbox"]').forEach(decorate);
			}
		}
	});

	function decorate(box) {
		const item = box.closest('li');

		// On the whole item: the native checkbox is over its label.
		item.title = item.textContent.trim();
		item.style.setProperty('--up-severity', color(CLASSES[box.value]));
	}

	function color(class_name) {
		const probe = document.createElement('div');

		probe.className = class_name;
		probe.hidden = true;
		document.body.append(probe);

		const result = window.getComputedStyle(probe).backgroundColor;

		probe.remove();

		return result;
	}
})();
