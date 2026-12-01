/*
 * sort_last_value: Latest data, the list can be sorted by last value (click on the header). All the items of the filter are sorted,
 * not only the page: the requests of the list go to actions that extend the native ones.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	const STORAGE_KEY = 'usabilitypack.latestsort';

	// 8.0, 7.0.
	const ACTIONS = {'latest.view.data': 'usabilitypack.latestdata', 'latest.view.refresh': 'usabilitypack.latestrefresh'};

	if (!up.page || !Object.values(up.page.columns).some(({sort}) => sort)) {
		return;
	}

	// 'ASC', 'DESC', null = native order.
	let order = readOrder();

	replaceRequests();
	document.addEventListener('click', onClick, true);
	up.onChange(drawHeader);

	// 7.0: the list of the page comes in the native order.
	window.addEventListener('load', () => {
		if (order !== null && !document.getElementById('datatable-latest')) {
			reload();
		}
	});

	function readOrder() {
		try {
			const value = window.sessionStorage.getItem(STORAGE_KEY);

			return ['ASC', 'DESC'].includes(value) ? value : null;
		}
		catch (e) {
			return null;
		}
	}

	function setOrder(value) {
		order = value;

		try {
			window.sessionStorage.setItem(STORAGE_KEY, value || '');
		}
		catch (e) {
			// Not available.
		}

		drawHeader();
	}

	// Native requests of the list, 8.0 (fetch) and 7.0 (jQuery).
	function replaceRequests() {
		const native = window.fetch;

		window.fetch = function (url, ...args) {
			return native.call(this, typeof url === 'string' ? newUrl(url) : url, ...args);
		};

		const init = () => window.jQuery && window.jQuery.ajaxPrefilter((options) => {
			// Counters of the filter tabs.
			if (typeof options.data !== 'string' || !/(^|&)filter_counters=/.test(options.data)) {
				options.url = newUrl(options.url);
			}
		});

		if (document.readyState === 'loading') {
			document.addEventListener('DOMContentLoaded', init);
		}
		else {
			init();
		}
	}

	function newUrl(url) {
		const match = order !== null ? /[?&]action=(latest\.view\.(?:data|refresh))(?=&|$)/.exec(url) : null;

		return match ? url.replace('action=' + match[1], 'action=' + ACTIONS[match[1]]) + '&up_sortorder=' + order : url;
	}

	function reload() {
		const table = document.getElementById('datatable-latest');

		if (table) {
			// Native event of the list.
			table.dispatchEvent(new CustomEvent('init', {detail: {force_load: true}}));
		}
		else if (typeof view !== 'undefined' && typeof view.refresh === 'function') {
			view.unscheduleRefresh();
			view.refresh();
		}
	}

	function onClick(e) {
		const link = e.target instanceof Element ? e.target.closest('.up-sort, .datatable-header a, .list-table thead a') : null;

		if (!link) {
			return;
		}

		if (link.classList.contains('up-sort')) {
			e.preventDefault();
			e.stopImmediatePropagation();
			setOrder(order === 'ASC' ? 'DESC' : 'ASC');
			reload();
		}
		else {
			// Native sort by another column.
			setOrder(null);
		}
	}

	// Header as the one of the native sortable columns, drawn again by the native code at every refresh.
	function drawHeader() {
		document.documentElement.classList.toggle('up-latest-sorted', order !== null);

		for (const {cell, label} of up.columns().filter(({column}) => column.sort)) {
			let link = cell.querySelector('.up-sort');

			if (!link) {
				link = document.createElement('a');
				link.href = '#';
				link.className = 'up-sort';

				const arrow = document.createElement('span');

				if (cell.matches('th')) {
					link.append(...label.childNodes, arrow);
					label.append(link);
				}
				else {
					const name = document.createElement('span');

					name.className = 'name';
					name.append(...label.childNodes);
					link.classList.add('header-link');
					link.append(name, arrow);
					label.replaceWith(link);
					cell.classList.add('datatable-cell-header-link');
				}

				arrow.dataset.upArrow = '';
			}

			const arrow = link.querySelector('[data-up-arrow]');
			const class_name = order === null ? '' : (order === 'ASC' ? 'arrow-up' : 'arrow-down');

			// Not at every call: it would be a change of the page.
			if (arrow.className !== class_name) {
				arrow.className = class_name;
				link.classList.toggle('header-link-sorted', order !== null && !cell.matches('th'));
			}
		}
	}
})();
