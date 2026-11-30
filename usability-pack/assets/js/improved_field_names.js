/*
 * improved_field_names: labels that say what they are ("Name" of Latest data is the item), in the filter and in the list.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	if (!up.page) {
		return;
	}

	up.onChange(() => {
		for (const field of up.page.fields.filter(({label}) => label)) {
			for (const form of up.filterForms()) {
				const input = form.querySelector('[name="' + field.name + '"]');
				const label = input ? up.fieldLabel(input) : null;

				if (label) {
					up.rename(label, field.label);
				}
			}
		}

		for (const {label, column} of up.columns()) {
			if (column.label) {
				up.rename(label, column.label);
			}
		}
	});
})();
