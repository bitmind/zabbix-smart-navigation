/*
 * active_filters: the labels of the filter fields that are set are in bold; an empty list shows which filters are active,
 * with the buttons to remove them.
 *
 * The values are user data: textContent only.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	const page = up.page;

	if (!page) {
		return;
	}

	const TYPES = {
		multiselect: {
			node: (form, field) => form.querySelector('.multiselect[id^="' + field.prefix + '"]'),
			values: (node) => [...node.querySelectorAll('.multiselect-list > li')]
				.map((item) => item.dataset.label || item.textContent.trim()),
			clear: (node) => window.jQuery(node).multiSelect('clean')
		},
		text: {
			node: (form, field) => form.querySelector('input[name="' + field.name + '"]'),
			values: (node) => node.value.trim() === '' ? [] : [node.value.trim()],
			clear: (node) => node.value = ''
		},
		radio: {
			node: (form, field) => {
				const radio = form.querySelector('input[name="' + field.name + '"]');

				return radio ? radio.closest('ul') : null;
			},
			values: (node, field) => {
				const radio = node.querySelector('input:checked');

				return radio && radio.value !== field.off
					? [node.querySelector('label[for="' + radio.id + '"]').textContent]
					: [];
			},
			clear: (node, field) => node.querySelector('input[value="' + field.off + '"]').checked = true
		},
		checkbox: {
			node: (form, field) => form.querySelector('input[type="checkbox"][name="' + field.name + '"]'),
			values: (node, field) => node.checked === field.off ? [] : [node.checked ? 'Yes' : 'No'],
			clear: (node, field) => {
				node.checked = field.off;
				// Other fields can depend on it.
				node.dispatchEvent(new Event('change', {bubbles: true}));
			}
		},
		checkboxes: {
			node: (form, field) => {
				const box = form.querySelector('input[type="checkbox"][name^="' + field.prefix + '"]');

				return box ? box.closest('ul') : null;
			},
			values: (node) => [...node.querySelectorAll('input:checked')]
				.map((box) => node.querySelector('label[for="' + box.id + '"]').textContent.trim()),
			clear: (node) => node.querySelectorAll('input:checked').forEach((box) => box.checked = false)
		},
		tags: {
			node: (form) => form.querySelector('table[id^="tags_"]'),
			values: (node) => tagRows(node).map((row) => row.text),
			clear: (node) => tagRows(node).forEach((row) => row.clear())
		}
	};

	// Values and buttons shown for the filter that was applied; the form can hold changes not applied yet.
	let applied = [];
	let edited = false;

	for (const event of ['pointerdown', 'keydown', 'input']) {
		document.addEventListener(event, (e) => {
			const form = up.filterForm();

			if (form && e.target instanceof Element && form.contains(e.target)) {
				edited = true;
			}
		}, true);
	}

	// Apply, another filter tab, subfilter.
	document.addEventListener('urlset.tabfilter', () => {
		edited = false;
		update();
	}, true);

	for (const event of ['input', 'change', 'click']) {
		document.addEventListener(event, () => window.setTimeout(update, 0), true);
	}

	up.onChange(update);

	function update() {
		const form = up.filterForm();

		if (!form) {
			return;
		}

		const fields = page.fields.map((field) => readField(form, field)).filter((field) => field !== null);

		fields.forEach(highlight);

		if (!edited) {
			applied = [...fields.filter((field) => field.values.length), ...subfilters(form)];
		}

		explainEmptyList();
	}

	function readField(form, field) {
		const type = TYPES[field.type];
		const node = type.node(form, field);
		const label = node ? up.fieldLabel(node) : null;

		if (!label) {
			return null;
		}

		return {
			label,
			name: label.textContent.trim(),
			values: type.values(node, field),
			remove: () => {
				type.clear(node, field);
				apply();
			},
			clear: () => type.clear(node, field)
		};
	}

	function tagRows(table) {
		return [...table.querySelectorAll('tr.form_row')].map((row) => {
			const tag = row.querySelector('input[name$="[tag]"]');
			const value = row.querySelector('input[name$="[value]"]:not([type="hidden"])');
			const operator = row.querySelector('z-select button, z-select .focusable');

			return {
				tag,
				text: [tag ? tag.value : '', operator ? operator.textContent.trim() : '', value ? value.value : '']
					.filter((text) => text !== '').join(' '),
				clear: () => {
					[tag, value].forEach((input) => {
						if (input) {
							input.value = '';
						}
					});

					// The last row stays (empty).
					if (table.querySelectorAll('tr.form_row').length > 1) {
						row.querySelector('.element-table-remove').click();
					}
				}
			};
		}).filter((row) => row.tag && row.tag.value !== '');
	}

	/*
	 * Values of the subfilter: hidden fields of the form (7.0 and 8.0). Their native names are in the subfilter, which is not
	 * there when the list is empty: they are collected while it is.
	 */
	const subfilter_names = new Map();

	function subfilters(form) {
		document.querySelectorAll('.tabfilter-subfilter a[data-key]').forEach((link) => {
			subfilter_names.set(link.dataset.key + '\n' + link.dataset.value, link.textContent.trim());
		});

		return [...form.elements].filter((input) => /^subfilter_/.test(input.name)).map((input) => {
			const {name, value} = input;
			const [, kind, tag] = name.match(/^subfilter_([^[]+)(?:\[([^\]]+)\])?/);
			const key = tag ? decode(tag) : kind;

			return {
				name: 'Subfilter',
				values: [(tag ? key + ': ' : '') + (subfilter_names.get(key + '\n' + value) || value)],
				remove: () => view.unsetSubfilter([name, value]),
				clear: () => input.remove()
			};
		});
	}

	function decode(text) {
		try {
			return decodeURIComponent(text);
		}
		catch (e) {
			return text;
		}
	}

	// Native Apply.
	function apply() {
		const button = document.querySelector('.tabfilter-container button[name="filter_apply"]');

		if (button) {
			button.click();
		}
	}

	function highlight({label, values}) {
		const set = values.length > 0;

		if (label.classList.contains('up-filter-set') !== set) {
			label.classList.toggle('up-filter-set', set);
		}
	}

	function explainEmptyList() {
		const lists = page.list.map((list) => list + ' .no-data-message').join(', ');
		const texts = applied.map((field) => field.name + ': ' + field.values.join(', '));
		const key = texts.join('\n');

		for (const message of document.querySelectorAll(lists)) {
			const current = message.querySelector(':scope > .up-active-filters');

			if (current && current.dataset.key === key) {
				continue;
			}

			if (current) {
				current.remove();
			}

			if (applied.length) {
				message.append(activeFilters(applied.map((field, i) => ({text: texts[i], remove: field.remove})), key));
			}
		}
	}

	function activeFilters(items, key) {
		const box = document.createElement('div');
		const title = document.createElement('div');
		const list = document.createElement('div');

		box.className = 'up-active-filters';
		box.dataset.key = key;
		// Not the grey of the native message.
		box.style.color = window.getComputedStyle(document.body).color;
		title.textContent = items.length === 1 ? '1 filter is active:' : items.length + ' filters are active:';
		list.className = 'up-active-list';

		for (const item of items) {
			const chip = document.createElement('span');
			const text = document.createElement('span');
			const remove = document.createElement('button');

			chip.className = 'up-active-filter';
			text.textContent = item.text;
			text.title = item.text;
			remove.type = 'button';
			remove.className = 'up-active-remove';
			remove.textContent = '\u00d7';
			remove.title = 'Remove this filter';
			remove.setAttribute('aria-label', 'Remove: ' + item.text);
			remove.addEventListener('click', () => {
				edited = false;
				item.remove();
			});
			chip.append(text, remove);
			list.append(chip);
		}

		if (page.reset_all && items.length > 1) {
			const clear = document.createElement('button');

			clear.type = 'button';
			clear.className = 'btn-link up-active-clear';
			clear.textContent = 'Reset all';
			clear.addEventListener('click', () => {
				const form = up.filterForm();

				edited = false;

				if (form) {
					page.fields.map((field) => readField(form, field)).filter((field) => field !== null)
						.forEach((field) => field.clear());
					subfilters(form).forEach((field) => field.clear());
					apply();
				}
			});
			list.append(clear);
		}

		box.append(title, list);

		return box;
	}
})();
