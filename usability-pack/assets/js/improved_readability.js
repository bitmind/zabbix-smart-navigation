/*
 * improved_readability: icons in the list headers, main columns tinted, last values in a monospaced font, no empty tag row
 * in the filter.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	// Native icons; the second one when the first is missing (7.0).
	const ICON_HOST = ['zi-server', 'zi-inventory'];
	const ICON_ITEM = ['zi-reports'];

	// The native one is Courier New: too thin.
	const MONO_FONT = 'ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';

	// Page: list of the page, icons of the headers, tinted columns, monospaced columns (native labels). A header can
	// be renamed by improved_field_names.
	const PAGES = {
		'latest.view': {
			list: '#datatable-latest, form[name="items"] .list-table',
			icons: {'Host': ICON_HOST, 'Name': ICON_ITEM, 'Item': ICON_ITEM},
			tint: ['Name', 'Item', 'Last value'],
			mono: ['Last value']
		}
	};

	const page = PAGES[up.action];

	if (!page) {
		return;
	}

	// Tables in use (Add, or a value being typed): shown even if empty, until Apply or the last Remove.
	const opened_tables = new WeakSet();

	const style = document.createElement('style');
	let style_text = '';
	let hover_color = null;

	document.head.append(style);
	document.addEventListener('click', onClick, true);
	document.addEventListener('input', (e) => {
		const table = e.target instanceof Element ? e.target.closest('table[id^="tags_"]') : null;

		if (table) {
			opened_tables.add(table);
		}
	}, true);

	// Values set by a click on a tag, by a script or by a filter tab.
	for (const event of ['change', 'click', 'urlset.tabfilter']) {
		document.addEventListener(event, () => window.setTimeout(updateTags, 0), true);
	}

	up.onChange(() => {
		const headers = up.headers(page.list);

		headers.forEach(({label}) => addIcon(label));
		setColumns(headers);
		updateTags();
	});

	function addIcon(label) {
		const name = Object.keys(page.icons).find((text) => up.ownText(label) === up.text(text));

		if (!name || label.querySelector('.up-header-icon')) {
			return;
		}

		const icon = document.createElement('span');

		label.prepend(icon);

		for (const class_name of page.icons[name]) {
			icon.className = 'up-header-icon ' + class_name;

			if (!['none', 'normal', ''].includes(window.getComputedStyle(icon, '::before').content)) {
				break;
			}
		}
	}

	// Rules by position of the header: nothing to do when the rows are drawn again.
	function setColumns(headers) {
		const lists = page.list.split(',').map((list) => list.trim());
		const cells = (labels, rows) => headers
			.filter(({label}) => labels.some((text) => up.ownText(label) === up.text(text)))
			.map(({cell}) => [...cell.parentNode.children].indexOf(cell) + 1)
			.flatMap((position) => lists.flatMap((list) => [
				list + ' .datatable-body > .datatable-row' + rows + ' > .datatable-cell:nth-child(' + position + ')',
				list + ' > tbody > tr' + rows + ' > td:nth-child(' + position + ')'
			])).join(',\n');
		const tint = cells(page.tint, ':not(.row-selected):not(:hover)');
		const mono = cells(page.mono, '');
		const text = (tint ? tint + ' {\n\tbackground-color: ' + hoverColor() + ';\n}\n' : '')
			+ (mono ? mono + ' {\n\tfont-family: ' + MONO_FONT + ';\n}\n' : '');

		if (text !== style_text) {
			style_text = text;
			style.textContent = text;
		}
	}

	// Color of the sortable headers under the mouse, from the theme.
	function hoverColor() {
		if (hover_color === null) {
			hover_color = 'transparent';

			for (const sheet of document.styleSheets) {
				try {
					for (const rule of sheet.cssRules) {
						if (rule.selectorText && rule.selectorText.includes('.list-table thead th a:hover')
								&& rule.style.backgroundColor) {
							hover_color = rule.style.backgroundColor;
						}
					}
				}
				catch (e) {
					// Style sheet of another site.
				}
			}
		}

		return hover_color;
	}

	function tagTables() {
		return document.querySelectorAll('.tabfilter-container form table[id^="tags_"]');
	}

	function isEmpty(table) {
		return [...table.querySelectorAll('tr.form_row input[name$="[tag]"], tr.form_row input[name$="[value]"]')]
			.every((field) => field.value === '');
	}

	// No tags: only Add. The fields stay in the form, the filter does not change.
	function updateTags() {
		for (const table of tagTables()) {
			table.classList.toggle('up-no-tags', !opened_tables.has(table) && isEmpty(table)
				&& table.querySelector('tr.form_row') !== null
			);
		}
	}

	function onClick(e) {
		const button = e.target instanceof Element ? e.target.closest('button') : null;

		if (!button) {
			return;
		}

		const table = button.closest('table[id^="tags_"]');

		if (button.name === 'filter_apply') {
			tagTables().forEach((other) => opened_tables.delete(other));
		}
		else if (table && button.name === 'tags_add') {
			opened_tables.add(table);

			// The first Add shows the empty row that is already there.
			if (table.classList.contains('up-no-tags')) {
				e.preventDefault();
				e.stopImmediatePropagation();
				updateTags();
				table.querySelector('tr.form_row input[name$="[tag]"]').focus();
			}
		}
		else if (table && button.classList.contains('element-table-remove')) {
			window.setTimeout(() => {
				if (table.querySelectorAll('tr.form_row').length < 2 && isEmpty(table)) {
					opened_tables.delete(table);
					updateTags();
				}
			}, 0);
		}
	}
})();
