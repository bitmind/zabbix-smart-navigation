/*
 * short_duration: at most two units in the durations of a list ("10h 56m 42s" -> "10h 56m"), all of them in the tooltip.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;
	const UNITS = 2;

	if (!up.page || !Object.values(up.page.columns).some(({duration}) => duration)) {
		return;
	}

	up.onChange(() => {
		for (const column of up.columns().filter(({column}) => column.duration)) {
			up.cells(column).forEach(shorten);
		}
	});

	function shorten(cell) {
		const node = cell.firstChild;

		// Only a text; the cell is drawn again, whole, when the list is updated.
		if (cell.childNodes.length !== 1 || node.nodeType !== Node.TEXT_NODE) {
			return;
		}

		const text = node.nodeValue.trim();
		const units = text.split(/\s+/);

		if (units.length > UNITS) {
			cell.title = text;
			node.nodeValue = units.slice(0, UNITS).join(' ');
		}
	}
})();
