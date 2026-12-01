/*
 * improved_readability: icons in the list headers and before the hosts, main columns tinted, last values in a monospaced font (8.0), no empty tag and
 * inventory rows in the filter.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	if (!up.page) {
		return;
	}

	// The native one is Courier New: too thin.
	const MONO_FONT = 'ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';

	// Tables in use (Add, or a value being typed): shown even if empty, until Apply or the last Remove.
	const opened_tables = new WeakSet();

	const style = document.createElement('style');
	let style_text = '';
	let hover_color = null;

	document.head.append(style);
	document.addEventListener('click', onClick, true);
	document.addEventListener('input', (e) => {
		const table = e.target instanceof Element ? e.target.closest('table') : null;

		if (table && rowTables().includes(table)) {
			opened_tables.add(table);
		}
	}, true);

	// Values set by a click on a tag, by a script or by a filter tab.
	for (const event of ['change', 'click', 'urlset.tabfilter']) {
		document.addEventListener(event, () => window.setTimeout(updateRows, 0), true);
	}

	up.onChange(() => {
		const columns = up.columns();

		columns.filter(({column}) => column.icon).forEach(addIcon);
		columns.filter(({column}) => column.row_icon).forEach(addRowIcons);
		setColumns(columns);
		updateRows();
	});

	function addIcon({label, column}) {
		if (label.querySelector('.up-header-icon')) {
			return;
		}

		up.addIcon(label, column.icon).classList.add('up-header-icon');
	}

	function addRowIcons(column) {
		for (const cell of up.cells(column)) {
			const link = cell.querySelector('a');

			if (link && !cell.querySelector('.up-row-icon')) {
				const icon = up.addIcon(cell, column.column.row_icon);

				icon.classList.add('up-row-icon');
				link.before(icon);
			}
		}
	}

	// Rules by position of the header: nothing to do when the rows are drawn again.
	function setColumns(columns) {
		const cells = (option, rows, table = true) => columns
			.filter(({column}) => column[option])
			.map(({cell}) => [...cell.parentNode.children].indexOf(cell) + 1)
			.flatMap((position) => up.page.list.flatMap((list) => [
				list + ' .datatable-body > .datatable-row' + rows + ' > .datatable-cell:nth-child(' + position + ')',
				...(table ? [list + ' > tbody > tr' + rows + ' > td:nth-child(' + position + ')'] : [])
			])).join(',\n');
		const tint = cells('tint', ':not(.row-selected):not(:hover)');
		// Not in the tables of 7.0.
		const mono = cells('mono', '', false);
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

	// Tags and host inventory.
	function rowTables() {
		return up.filterForms().flatMap((form) => ['tags', 'inventory'].map((type) => up.fieldNode(form, {type})))
			.filter((table) => table !== null);
	}

	function isEmpty(table) {
		return [...table.querySelectorAll('tr.form_row input[name$="[tag]"], tr.form_row input[name$="[value]"]')]
			.every((field) => field.value === '');
	}

	// No tags (inventory fields): only Add. The fields stay in the form, the filter does not change.
	function updateRows() {
		for (const table of rowTables()) {
			table.classList.toggle('up-no-rows', !opened_tables.has(table) && isEmpty(table)
				&& table.querySelector('tr.form_row') !== null
			);
		}
	}

	function onClick(e) {
		const button = e.target instanceof Element ? e.target.closest('button') : null;

		if (!button) {
			return;
		}

		const table = rowTables().find((other) => other.contains(button));

		if (button === up.applyButton()) {
			rowTables().forEach((other) => opened_tables.delete(other));
		}
		else if (table && ['tags_add', 'inventory_add'].includes(button.name)) {
			opened_tables.add(table);

			// The first Add shows the empty row that is already there.
			if (table.classList.contains('up-no-rows')) {
				e.preventDefault();
				e.stopImmediatePropagation();
				updateRows();
				table.querySelector('tr.form_row input[type="text"]').focus();
			}
		}
		else if (table && button.classList.contains('element-table-remove')) {
			window.setTimeout(() => {
				if (table.querySelectorAll('tr.form_row').length < 2 && isEmpty(table)) {
					opened_tables.delete(table);
					updateRows();
				}
			}, 0);
		}
	}
})();
