/*
 * encryption_none: "None" in the column of the agent encryption is grey, as what is off, when it is the only value.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	if (!up.page || !Object.values(up.page.columns).some(({encryption}) => encryption)) {
		return;
	}

	up.onChange(() => {
		for (const column of up.columns().filter(({column}) => column.encryption)) {
			for (const cell of up.cells(column)) {
				// Incoming and outgoing values: green = accepted, also for "None".
				const values = cell.querySelectorAll('.status-container > span');

				if (values.length === 1 && values[0].classList.contains('status-green')
						&& values[0].textContent.trim() === up.text('None')) {
					values[0].classList.replace('status-green', 'status-grey');
				}
			}
		}
	});
})();
