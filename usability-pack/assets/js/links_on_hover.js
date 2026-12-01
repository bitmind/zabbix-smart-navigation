/*
 * links_on_hover: the links of some columns of a list are shown only on the row under the mouse; their counts (sup) and the
 * badges of the problems always.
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
				// 7.0: grey text when there is nothing to link.
				for (const link of cell.querySelectorAll('a:not(.problem-icon-link, .up-hover-link), span.disabled:not(.up-hover-link)')) {
					link.classList.add('up-hover-link');
				}
			}
		}
	});
})();
