/*
 * saved_filter_buttons: filters with tabs: "Save filter as" and "Update saved filter" at the right, only Apply and Reset in the
 * center. The native code finds the buttons by their name, inside the footer.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	const LABELS = {filter_update: 'Update saved filter', filter_new: 'Save filter as'};

	up.onChange(() => {
		for (const footer of document.querySelectorAll('.tabfilter-container .form-buttons:not(.up-filter-buttons)')) {
			const group = document.createElement('div');

			footer.classList.add('up-filter-buttons');
			group.className = 'up-saved-filter-buttons';

			for (const [name, label] of Object.entries(LABELS)) {
				const button = footer.querySelector('button[name="' + name + '"]');

				if (button) {
					up.rename(button, label);
					group.append(button);
				}
			}

			footer.append(group);
		}
	});
})();
