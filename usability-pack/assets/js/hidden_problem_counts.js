/*
 * hidden_problem_counts: number of problems next to "Show symptoms" and "Show suppressed problems", in the filter of Monitoring >
 * Problems:
 * the ones that match the rest of the filter and are shown only with that option.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	// Seconds between two updates, while the filter is visible.
	const INTERVAL = 60;

	const FIELDS = {
		symptoms: 'show_symptoms',
		suppressed: 'show_suppressed'
	};

	if (!up.page || !up.page.hidden_problem_counts) {
		return;
	}

	let last_query = null;
	let last_time = 0;
	let request = null;
	let counts = null;

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	}
	else {
		init();
	}

	function init() {
		// Filter applied or another filter tab (the URL is already the new one).
		document.addEventListener('urlset.tabfilter', load, true);

		// Filter opened.
		document.addEventListener('click', () => window.setTimeout(load, 300), true);
		document.addEventListener('visibilitychange', load);

		if (window.jQuery && typeof window.jQuery.subscribe === 'function') {
			// The period is in the user profile, not in the URL.
			window.jQuery.subscribe('timeselector.rangeupdate', () => {
				last_query = null;
				load();
			});
		}

		window.setInterval(load, 5000);
		up.onChange(draw);
		load();
	}

	// Only when there is something new to read: another filter, or old counts.
	function load() {
		const form = up.filterForm();
		const query = window.location.search;

		if (!form || form.offsetParent === null || document.hidden
				|| query === last_query && Date.now() - last_time < INTERVAL * 1000) {
			return;
		}

		if (query !== last_query) {
			counts = null;
			draw();
		}

		last_query = query;
		last_time = Date.now();

		if (request) {
			request.abort();
		}

		const current = request = new AbortController();

		fetch('zabbix.php?action=usabilitypack.problemcounts', {
			method: 'POST',
			body: new URLSearchParams({filter: query}),
			signal: current.signal
		})
			.then((response) => response.json())
			.then((data) => {
				if (data.error) {
					throw new Error(typeof data.error === 'string' ? data.error : (data.error.title || 'Error'));
				}

				counts = data;
				draw();
			})
			.catch((error) => {
				if (error.name !== 'AbortError') {
					console.warn('[usability-pack]', error);
				}
			});
	}

	function draw() {
		const form = up.filterForm();

		if (!form) {
			return;
		}

		for (const [key, name] of Object.entries(FIELDS)) {
			const label = form.querySelector('input[type="checkbox"][name="' + name + '"] + label');

			if (!label) {
				continue;
			}

			let node = label.nextElementSibling;

			if (!node || !node.classList.contains('up-count')) {
				node = document.createElement('span');
				node.className = 'up-count grey';
				label.after(node);
			}

			const text = counts && counts[key] ? counts[key] + (counts.limit ? '+' : '') : '';
			const title = 'Problems that match the rest of the filter and are shown only with this option'
				+ (counts && counts.limit ? ' (among the newest ' + counts.limit + ' problems)' : '');

			if (node.title !== title) {
				node.title = title;
			}

			if (node.textContent !== text) {
				node.textContent = text;
			}
		}
	}
})();
