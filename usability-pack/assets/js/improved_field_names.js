/*
 * improved_field_names: labels that say what they are ("Name" of Latest data is the name of the item).
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	// Page: list of the page, labels of the filter and of the list headers (native label -> new label).
	const PAGES = {
		'latest.view': {
			list: '#datatable-latest, form[name="items"] .list-table',
			filter: {'label[for="name"]': ['Name', 'Item name']},
			headers: {'Name': 'Item name'}
		}
	};

	const page = PAGES[up.action];

	if (!page) {
		return;
	}

	function rename(label, from, to) {
		for (const node of label.childNodes) {
			if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim() === up.text(from)) {
				node.nodeValue = up.text(to);
			}
		}
	}

	up.onChange(() => {
		for (const [selector, [from, to]] of Object.entries(page.filter)) {
			document.querySelectorAll('.tabfilter-container form ' + selector).forEach((label) => rename(label, from, to));
		}

		for (const {label} of up.headers(page.list)) {
			for (const [from, to] of Object.entries(page.headers)) {
				rename(label, from, to);
			}
		}
	});
})();
