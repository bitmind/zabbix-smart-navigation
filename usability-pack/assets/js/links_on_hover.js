/*
 * links_on_hover: in some columns of a list, the count (sup) comes before the link, and the links are links only on the row under
 * the mouse: on the others they are grey text, hidden without a count. Counts and badges of the problems always.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	if (!up.page || !Object.values(up.page.columns).some(({links}) => links)) {
		return;
	}

	let has_color = false;

	up.onChange(() => {
		for (const column of up.columns().filter(({column}) => column.links)) {
			for (const cell of up.cells(column)) {
				// 7.0: grey text when there is nothing to link, never shown.
				const link = cell.querySelector(':is(a, .disabled):not(.problem-icon-link)');
				const count = cell.querySelector('sup:not(.up-count)');

				if (link && count) {
					count.classList.add('up-count');
					link.classList.add('up-has-count');
					link.before(count);

					// Grey of the counts in this theme.
					if (!has_color) {
						has_color = true;
						document.documentElement.style.setProperty('--up-count-color', window.getComputedStyle(count).color);
					}
				}

				if (link) {
					link.classList.add(link.matches('a') ? 'up-hover-link' : 'up-no-link');
				}
			}
		}
	});
})();
