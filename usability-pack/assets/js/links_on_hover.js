/*
 * links_on_hover: in some columns of a list, the count (sup) comes before the link, and the links are shown only on the row under
 * the mouse; counts and badges of the problems always.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	if (!up.page || !Object.values(up.page.columns).some(({links}) => links)) {
		return;
	}

	up.onChange(() => {
		for (const column of up.columns().filter(({column}) => column.links)) {
			for (const cell of up.cells(column)) {
				// 7.0: grey text when there is nothing to link, never shown.
				const link = cell.querySelector(':is(a, .disabled):not(.problem-icon-link)');
				const count = cell.querySelector('sup:not(.up-count)');

				if (link && count) {
					count.classList.add('up-count');
					link.before(count);
				}

				if (link) {
					link.classList.add(link.matches('a') ? 'up-hover-link' : 'up-no-link');
				}
			}
		}
	});
})();
