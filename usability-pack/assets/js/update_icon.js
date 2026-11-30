/*
 * update_icon: the "Update" links of a list are a pencil, shown on the row under the mouse or selected.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	if (!up.page || !Object.values(up.page.columns).some(({update}) => update)) {
		return;
	}

	up.onChange(() => {
		for (const column of up.columns().filter(({column}) => column.update)) {
			for (const cell of up.cells(column)) {
				const link = cell.querySelector('a:not(.up-update)');

				if (link) {
					link.title = link.textContent.trim();
					link.classList.add('up-update', 'zi-pencil');
				}
			}
		}
	});
})();
