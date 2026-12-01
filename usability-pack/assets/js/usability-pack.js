/*
 * Usability pack: helpers shared by the tweaks (loaded before them, when at least one is enabled).
 *
 * ASCII only: non-ASCII characters as \uXXXX.
 */
window.UsabilityPack = (function () {
	'use strict';

	const action = new URLSearchParams(window.location.search).get('action') || window.location.pathname.split('/').pop();
	const page = Object.hasOwn(window.UsabilityPackPages, action) ? window.UsabilityPackPages[action] : null;
	const callbacks = [];
	let observer = null;

	function run(callback) {
		try {
			callback();
		}
		catch (error) {
			console.warn('[usability-pack]', error);
		}
	}

	// Native label in the language of the user (strings listed in Module::STRINGS).
	function text(string) {
		return typeof window.t === 'function' ? window.t(string) : string;
	}

	// Text of a label: only its own text, without the icons and the sort arrow.
	function ownText(label) {
		return [...label.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE)
			.map((node) => node.nodeValue).join('').trim();
	}

	// Icons of the objects (native ones, but up-icon-file of usability-pack.css); the second one when the first is missing (7.0).
	const ICONS = {
		host: ['zi-inventory'],
		item: ['zi-reports'],
		info: ['zi-circle-info'],
		proxy: ['zi-proxy', 'zi-arrows-left-right'],
		template: ['up-icon-file'],
		group: ['zi-dashboards']
	};

	// Element of a field of the filter, by type (pages.js).
	const FIELD_NODES = {
		multiselect: (form, field) => form.querySelector('.multiselect[id^="' + field.prefix + '"]'),
		text: (form, field) => form.querySelector('input[name="' + field.name + '"]'),
		radio: (form, field) => closest(form.querySelector('input[name="' + field.name + '"]'), 'ul'),
		checkbox: (form, field) => form.querySelector('input[type="checkbox"][name="' + field.name + '"]'),
		checkboxes: (form, field) => closest(
			form.querySelector('input[type="checkbox"][name^="' + field.prefix + '"]'), 'ul'
		),
		inventory: (form) => closest(form.querySelector('button[name="inventory_add"]'), 'table'),
		tags: (form) => closest(form.querySelector('button[name="tags_add"]'), 'table')
	};

	function span(cells) {
		return cells.reduce((total, cell) => total + (cell.colSpan || 1), 0);
	}

	function closest(node, selector) {
		return node ? node.closest(selector) : null;
	}

	return {
		// Definition of the page (pages.js), null = page not handled.
		page,
		text,

		/*
		 * Calls the function now and every time the page changes (lists, menus and filters are drawn by scripts), before
		 * the change is painted. The function must change nothing when there is nothing left to do.
		 */
		onChange(callback) {
			callbacks.push(callback);
			run(callback);

			if (!observer) {
				observer = new MutationObserver(() => callbacks.forEach(run));
				observer.observe(document.documentElement, {childList: true, subtree: true});
			}
		},

		// Columns of page.columns, with their native or new label: [{cell, label (element), column}, ...].
		columns() {
			const cells = document.querySelectorAll(page.list.flatMap((list) => [
				list + ' .datatable-header .datatable-cell-header',
				list + ' > thead > tr > th'
			]).join(', '));

			return [...cells].flatMap((cell) => {
				// 8.0: span or div; 7.0: link of the sortable columns, or the cell.
				const label = cell.querySelector('.name, .header-name') || cell.querySelector('a') || cell;
				const own = ownText(label);
				const name = Object.keys(page.columns)
					.find((key) => own === text(key) || own === text(page.columns[key].label || key));

				return name ? [{cell, label, column: page.columns[name]}] : [];
			});
		},

		// Cells of the rows under a header. 7.0: some cells take several columns, other rows are separators.
		cells({cell}) {
			const start = span([...cell.parentNode.children].slice(0, [...cell.parentNode.children].indexOf(cell)));
			const rows = cell.matches('th')
				? cell.closest('table').querySelectorAll(':scope > tbody > tr')
				: cell.closest('.datatable').querySelectorAll('.datatable-body > .datatable-row');

			return [...rows].flatMap((row) => {
				let position = 0;

				for (const own of row.children) {
					if (position === start && (own.colSpan || 1) === (cell.colSpan || 1)) {
						return [own];
					}

					position += own.colSpan || 1;
				}

				return [];
			});
		},

		// Adds the icon of an object before the content of an element.
		addIcon(parent, object) {
			const icon = document.createElement('span');

			parent.prepend(icon);

			for (const class_name of ICONS[object]) {
				icon.className = class_name;

				if (!['none', 'normal', ''].includes(window.getComputedStyle(icon, '::before').content)) {
					break;
				}
			}

			return icon;
		},

		// Changes the text of a label, not its icons.
		rename(label, name) {
			const new_text = text(name);

			for (const node of label.childNodes) {
				if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim() !== '' && node.nodeValue !== new_text) {
					node.nodeValue = new_text;
				}
			}
		},

		// Forms of the filter tabs, or of the filter of the pages without tabs.
		filterForms() {
			return [...document.querySelectorAll('.tabfilter-container .tabfilter-content-container form, '
				+ 'form[name="zbx_filter"]'
			)];
		},

		// Form of the selected filter tab, or of the filter.
		filterForm() {
			for (const label of document.querySelectorAll('.tabfilter-container .tabfilter-item-label.selected')) {
				const content = label.dataset.target ? document.getElementById(label.dataset.target) : null;
				const form = content ? content.querySelector('form') : null;

				if (form) {
					return form;
				}
			}

			return document.querySelector('.tabfilter-container') ? null : document.querySelector('form[name="zbx_filter"]');
		},

		// Native button Apply of the filter.
		applyButton() {
			return document.querySelector('.tabfilter-container button[name="filter_apply"], '
				+ 'form[name="zbx_filter"] button[name="filter_set"]'
			);
		},

		fieldNode(form, field) {
			return FIELD_NODES[field.type](form, field);
		},

		// Label of the row that holds an element of the filter (the two native layouts).
		fieldLabel(node) {
			const box = node.closest('.form-field, .table-forms-td-right');
			// 7.0, Actions: the field is not in a box.
			const label = box ? box.previousElementSibling : node.previousElementSibling;

			return label && !label.matches('label') ? label.querySelector('label') : label;
		}
	};
})();
