/*
 * Big picture: statistics on the problems of Monitoring > Problems, between the filter and the list (button near "Export to CSV").
 *
 * The data comes from bigpicture.data (same filter as the list) and is read again when the filter is applied or the time
 * selector changes. A click on a value sets the native filter (or the time selector). All the names are user data:
 * textContent only.
 *
 * ASCII only: non-ASCII characters as \uXXXX.
 */
(function () {
	'use strict';

	const LOG = '[big-picture]';
	const SVG_NS = 'http://www.w3.org/2000/svg';

	// Severities 0-5: theme classes, the colors are read from the page.
	const SEVERITY_CLASSES = ['na-bg', 'info-bg', 'warning-bg', 'average-bg', 'high-bg', 'disaster-bg'];
	const SEVERITIES_DESC = [5, 4, 3, 2, 1, 0];

	// Component values beyond this number are grouped as "Other" (number of --bp-series-* colors).
	const SERIES = 8;

	const DURATION_LABELS = [['<1', 'min'], ['1-10', 'min'], ['10-60', 'min'], ['1-6', 'hours'], ['6-12', 'hours'],
		['12-24', 'hours'], ['>24', 'hours']
	];

	const SHOW_HISTORY = '2';
	const TAG_EVAL_OR = '2';
	const TAG_EQUAL = '1';
	const ACK_ALL = '0';
	const ACK_ACKNOWLEDGED = '2';

	const FILTER_ID = 'monitoring_problem_filter';
	const STORAGE_KEY = 'bigpicture.active';

	const LABEL_SHOW = 'Problem statistics';
	const LABEL_HIDE = 'Hide Problem statistics';

	// Problems in the list from which the button draws attention.
	const PULSE_PROBLEMS = 50;

	// Pixels between the panels (--bp-gap).
	const GAP = 12;

	const COLUMNS = 24;
	const MIN_COLUMNS = 4;
	const MIN_HEIGHT = 110;

	// Rows of panels: default number of columns of each one. The user can change them, and the height of the rows.
	const LAYOUT = [
		{statistics: 6, severity: 8, hosts: 10},
		{timeline: 24},
		{groups: 12, component: 12},
		{tags: 12, triggers: 12},
		{actions: 12, duration: 12}
	];
	const LAYOUT_KEY = 'bigpicture.layout';

	// Milliseconds: the list of the problems of a bar opens / closes.
	const POP_OPEN = 150;
	const POP_CLOSE = 250;

	// Seconds.
	const MIN_REFRESH = 60;

	let dom = null;
	let toggle = null;
	let active = false;
	let load_timer = null;
	let severity_names = [];
	let severity_colors = [];
	let request = null;
	let last_data = null;

	// Filters set from the view: [{form, undo, apply}, ...]; history_index = entries of the browser history.
	let undo_stack = [];
	let history_index = 0;
	let last_width = 0;

	// Set by the user: {spans: {row: [columns, ...]}, heights: {row: pixels}, collapsed: [panel, ...]}, by index of the row.
	let sizes = {spans: {}, heights: {}, collapsed: []};

	// Timeline zoomed on its own, seconds: {from, to}, null = not zoomed.
	let zoom = null;

	// List of problems of a bar: bar (null = closed), timers; a drag is in progress.
	let pop_bar = null;
	let pop_open_timer = null;
	let pop_close_timer = null;
	let dragging = false;

	// Sections of "Tags" opened / closed by the user: tag => open. The first one is open by default.
	const tag_states = new Map();

	if (new URLSearchParams(window.location.search).get('action') !== 'problem.view') {
		return;
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	}
	else {
		init();
	}

	function init() {
		// Not there in kiosk mode.
		const export_csv = document.getElementById('export_csv');
		const item = export_csv ? export_csv.closest('li') : null;
		const filter = document.getElementById(FILTER_ID);

		if (!item || !filter) {
			return;
		}

		toggle = el('button', '', LABEL_SHOW);
		toggle.type = 'button';
		toggle.id = 'big-picture-toggle';
		toggle.addEventListener('click', () => setActive(!active));

		item.before(el('li', '', toggle));
		initPulse();

		history_index = historyIndex(window.history.state);
		window.addEventListener('popstate', (e) => onPopState(historyIndex(e.state)));

		// Filter applied or filter tab changed (TABFILTER_EVENT_URLSET: the URL is already the new one).
		filter.addEventListener('urlset.tabfilter', () => {
			checkUndoStack();
			zoom = null;
			scheduleLoad();
		});

		if (window.jQuery && typeof window.jQuery.subscribe === 'function') {
			// The period is already saved in the profile, where the data action reads it.
			window.jQuery.subscribe('timeselector.rangeupdate', () => {
				zoom = null;
				scheduleLoad();
			});
		}

		if (readActive()) {
			setActive(true);
		}
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* Helpers                                                                                                    */
	/* ---------------------------------------------------------------------------------------------------------- */

	function el(tag, class_name = '', ...children) {
		const node = document.createElement(tag);

		if (class_name) {
			node.className = class_name;
		}

		node.append(...children.filter((child) => child !== null && child !== undefined));

		return node;
	}

	function svg(tag, attributes = {}, ...children) {
		const node = document.createElementNS(SVG_NS, tag);

		for (const [name, value] of Object.entries(attributes)) {
			node.setAttribute(name, value);
		}

		node.append(...children);

		return node;
	}

	function plural(count, singular, several = singular + 's') {
		return count + ' ' + (count === 1 ? singular : several);
	}

	function cut(text, length) {
		return text.length > length ? text.slice(0, length - 1).trimEnd() + '\u2026' : text;
	}

	// Nested groups differ at the end of the name.
	function cutStart(text, length) {
		return text.length > length ? '\u2026' + text.slice(1 - length).trimStart() : text;
	}

	// History: the problems are the ones started in the period.
	function problems(count) {
		return plural(count, last_data.history ? 'new problem' : 'problem');
	}

	// Last column of some tables and line of their tooltips, with History only.
	function unresolvedHead() {
		return last_data.history ? el('th', 'bp-num', 'Unresolved') : null;
	}

	function unresolvedCell(item) {
		return last_data.history ? el('td', 'bp-num', String(item.unresolved)) : null;
	}

	function unresolvedTip(item) {
		return last_data.history ? [item.unresolved + ' unresolved'] : [];
	}

	function percent(count, total) {
		return total ? Math.round(count / total * 1000) / 10 + '%' : '0%';
	}

	function sum(list) {
		return list.reduce((total, value) => total + value, 0);
	}

	// Rounded upper limit of an axis and its ticks (integers).
	function niceScale(max, ticks) {
		const rough = Math.max(1, max / ticks);
		const power = 10 ** Math.floor(Math.log10(rough));
		const step = Math.max(1, [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough));
		const top = Math.max(step, Math.ceil(max / step) * step);
		const values = [];

		for (let value = 0; value <= top; value += step) {
			values.push(value);
		}

		return {top, values};
	}

	/*
	 * Makes a mark or a row clickable (mouse and keyboard). Without an action (filter not applicable) only the tooltip
	 * is set. "tip" is a list of lines (show_tip false: only read by screen readers).
	 */
	function interactive(node, tip, action = null, show_tip = true) {
		const lines = action ? [...tip, 'Click to filter'] : tip;

		node.addEventListener('mousemove', (e) => {
			if (show_tip && !dragging) {
				showTip(lines, e.clientX, e.clientY);
			}
		});
		node.addEventListener('mouseleave', hideTip);

		if (action) {
			const run = () => {
				hideTip();
				action();
			};

			node.classList.add('bp-link');
			node.setAttribute('role', 'button');
			node.setAttribute('tabindex', '0');
			node.setAttribute('aria-label', tip.join(', '));
			node.addEventListener('click', run);
			node.addEventListener('keydown', (e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					run();
				}
			});
			node.addEventListener('focus', () => {
				if (show_tip && node.matches(':focus-visible')) {
					const rect = node.getBoundingClientRect();

					showTip(lines, rect.left + rect.width / 2, rect.bottom);
				}
			});
			node.addEventListener('blur', hideTip);
		}

		return node;
	}

	function showTip(lines, x, y) {
		dom.tip.replaceChildren(...lines.map((line, i) => el('div', i === 0 ? 'bp-tip-title' : '', line)));
		dom.tip.hidden = false;

		const width = dom.tip.offsetWidth;
		const height = dom.tip.offsetHeight;

		dom.tip.style.left = Math.max(4, Math.min(x + 14, window.innerWidth - width - 8)) + 'px';
		dom.tip.style.top = (y + 18 + height > window.innerHeight ? Math.max(4, y - height - 10) : y + 18) + 'px';
	}

	function hideTip() {
		dom.tip.hidden = true;
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* View                                                                                                       */
	/* ---------------------------------------------------------------------------------------------------------- */

	function build() {
		const body = el('div', 'bp-body');
		const tip = el('div', 'bp-tip');
		// The tooltip is outside of the size container, which would be the reference of its fixed position.
		const pop = el('div', 'bp-pop');
		const view = el('div', 'bp-view', el('div', 'bp-container', body), pop, tip);

		tip.hidden = pop.hidden = true;
		pop.addEventListener('mouseenter', () => {
			window.clearTimeout(pop_open_timer);
			window.clearTimeout(pop_close_timer);
		});
		pop.addEventListener('mouseleave', hidePopSoon);
		document.addEventListener('keydown', (e) => {
			if (e.key === 'Escape') {
				hidePop();
			}
		});
		// The list stays where it is when the page scrolls under it.
		document.addEventListener('scroll', (e) => {
			if (!(e.target instanceof Element) || !pop.contains(e.target)) {
				hidePop();
			}
		}, true);

		readSizes();
		document.getElementById(FILTER_ID).after(view);

		// The timeline is drawn for the width of the view.
		new ResizeObserver(() => {
			if (active && last_data && !dragging && Math.abs(body.clientWidth - last_width) > 20) {
				render(last_data);
			}
		}).observe(body);

		return {view, body, tip, pop};
	}

	// Shows or hides the statistics, above the list.
	function setActive(value) {
		active = value;
		saveActive();
		toggle.classList.remove('bp-pulse');

		toggle.textContent = active ? LABEL_HIDE : LABEL_SHOW;

		if (active) {
			dom = dom || build();
			dom.view.hidden = false;
			alignView();
			readTheme();
			load();
		}
		else {
			cancel();

			if (dom) {
				hideTip();
				hidePop();
				dom.view.hidden = true;
			}
		}
	}

	/*
	 * Short halo of the button (CSS animation, color of the button) when the list gets long: at page load, or when a
	 * refresh or a filter brings it over PULSE_PROBLEMS.
	 */
	function initPulse() {
		let many = false;
		let timer = null;

		const check = () => {
			const count = listCount();

			if (count === null) {
				return;
			}

			if (count >= PULSE_PROBLEMS && !many && !active) {
				toggle.style.setProperty('--bp-pulse', window.getComputedStyle(toggle).backgroundColor);
				toggle.classList.add('bp-pulse');
			}

			many = count >= PULSE_PROBLEMS;
		};

		toggle.addEventListener('animationend', () => toggle.classList.remove('bp-pulse'));

		// The native list is drawn again at every refresh.
		new MutationObserver(() => {
			window.clearTimeout(timer);
			timer = window.setTimeout(check, 300);
		}).observe(document.querySelector('main') || document.body, {childList: true, subtree: true});

		check();
	}

	// "Displaying 1 to 50 of 1000+ found", in any language: the highest number. null = list not there yet.
	function listCount() {
		const stats = document.querySelector('#problem_form .table-stats, #flickerfreescreen_problem .table-stats');
		const numbers = stats ? stats.textContent.match(/\d+/g) : null;

		return numbers ? Math.max(...numbers.map(Number)) : null;
	}

	// Same distance from the filter as between the panels (the native one differs between versions).
	function alignView() {
		const filter = document.getElementById(FILTER_ID);

		dom.view.style.marginTop = dom.view.style.paddingTop = '0';

		const missing = GAP - (dom.view.getBoundingClientRect().top - filter.getBoundingClientRect().bottom);

		// A positive margin could collapse with the one of the filter.
		dom.view.style[missing > 0 ? 'paddingTop' : 'marginTop'] = missing + 'px';
	}

	// The view is kept on page reload, in the same browser tab.
	function saveActive() {
		try {
			window.sessionStorage.setItem(STORAGE_KEY, active ? '1' : '0');
		}
		catch (e) {
			// Not available.
		}
	}

	function readActive() {
		try {
			return window.sessionStorage.getItem(STORAGE_KEY) === '1';
		}
		catch (e) {
			return false;
		}
	}

	// Filter applied, filter tab changed, time selector changed: several events can come together.
	function scheduleLoad(delay = 150) {
		window.clearTimeout(load_timer);

		if (active) {
			load_timer = window.setTimeout(load, delay);
		}
	}

	function cancel() {
		window.clearTimeout(load_timer);

		if (request) {
			request.abort();
			request = null;
		}
	}

	// Colors of the current theme (also custom severity colors), read from native elements.
	function readTheme() {
		const table = el('table', 'list-table');
		const head = document.createElement('th');
		const cell = document.createElement('td');
		const probe = el('div', 'bp-probe', table);
		const boxes = SEVERITY_CLASSES.map((name) => el('span', name));

		table.append(el('thead', '', el('tr', '', head)), el('tbody', '', el('tr', '', cell)));
		probe.append(...boxes);
		document.body.append(probe);

		const style = (node) => window.getComputedStyle(node);
		const opaque = (color) => !/^(transparent|rgba\(.*, 0\))$/.test(color);
		const page = [document.body, document.documentElement].map((node) => style(node).backgroundColor).find(opaque)
			|| 'rgb(255, 255, 255)';
		const panel = [cell, table].map((node) => style(node).backgroundColor).find(opaque) || page;
		const [r, g, b] = (panel.match(/[\d.]+/g) || [255, 255, 255]).map(Number);
		const dark = 0.299 * r + 0.587 * g + 0.114 * b < 128;

		severity_colors = boxes.map((node) => style(node).backgroundColor);

		dom.view.classList.toggle('bp-dark', dark);

		for (const [name, value] of Object.entries({
			'--bp-page': page,
			'--bp-panel': panel,
			'--bp-text': style(document.body).color,
			'--bp-muted': style(head).color
		})) {
			dom.view.style.setProperty(name, value);
		}

		probe.remove();
	}

	function load() {
		cancel();

		const current = request = new AbortController();

		// The previous statistics stay visible until the new ones arrive.
		dom.body.classList.add('is-loading', 'is-loading-fadein');

		if (!dom.body.firstChild) {
			dom.body.append(el('div', 'bp-message'));
		}

		fetch('zabbix.php?action=bigpicture.data', {
			method: 'POST',
			body: new URLSearchParams({filter: window.location.search, ...(zoom ? {zoom_from: zoom.from, zoom_to: zoom.to} : {})}),
			signal: current.signal
		})
			.then((response) => response.json())
			.then((data) => {
				if (data.error) {
					throw new Error(typeof data.error === 'string' ? data.error : (data.error.title || 'Error'));
				}

				render(data);
				scheduleRefresh(data.refresh);
			})
			.catch((error) => {
				if (error.name !== 'AbortError') {
					console.warn(LOG, error);
					message(error.message || 'Cannot read the statistics.', 'red');
				}
			})
			.finally(() => {
				if (request === current) {
					request = null;
					dom.body.classList.remove('is-loading', 'is-loading-fadein');
				}
			});
	}

	// Refresh interval of the user profile (seconds, 0 = off), as for the native list; at least MIN_REFRESH.
	function scheduleRefresh(seconds) {
		if (seconds && active) {
			window.clearTimeout(load_timer);
			load_timer = window.setTimeout(autoRefresh, Math.max(MIN_REFRESH, seconds) * 1000);
		}
	}

	function autoRefresh() {
		// Not while a value is being read or the browser tab is hidden: again in a moment.
		if (document.hidden || !dom.tip.hidden || pop_bar || dragging) {
			load_timer = window.setTimeout(autoRefresh, 2000);
		}
		else {
			load();
		}
	}

	function message(text, class_name = '') {
		hideTip();
		hidePop();
		last_data = null;
		dom.body.replaceChildren(el('div', 'bp-message ' + class_name, text));
	}

	function render(data) {
		severity_names = data.severity_names;

		if (!data.events.new) {
			message(data.history ? 'No problems in this period with the current filter.' : 'No problems with the current filter.');

			return;
		}

		hideTip();
		hidePop();
		last_data = data;
		last_width = dom.body.clientWidth;

		const grid = el('div', 'bp-grid',
			panel('statistics', ['Statistics', limitNote(data)], statisticsTable(data)),
			panel('severity', ['Severity'], severitiesTable(data)),
			panel('hosts', ['Top hosts'], hostsTable(data.top_hosts)),
			panel('timeline', ['Timeline', zoomReset()], timelineChart(data.timeline), severityLegend(data.severities)),
			panel('groups', ['Top host groups'], ...hostGroupsChart(data.host_groups)),
			panel('component', ['Component tag'], ...componentChart(data.component, data.component_tag)),
			panel('tags', ['Tags'], tagsList(data.tags)),
			panel('triggers', ['Top triggers'], triggersTable(data.triggers)),
			panel('actions', ['Actions'], actionsTable(data.actions)),
			panel('duration', ['Event duration'], ...durationsChart(data.durations, data.history))
		);

		// Same scroll position in the lists after a refresh.
		const lists = () => [...dom.body.querySelectorAll('.bp-scroll, .bp-content')];
		const scrolls = lists().map((node) => node.scrollTop);

		dom.body.replaceChildren(grid);
		lists().forEach((node, i) => node.scrollTop = scrolls[i] || 0);
	}

	function panel(id, title, ...content) {
		const row = LAYOUT.findIndex((panels) => id in panels);
		const index = Object.keys(LAYOUT[row]).indexOf(id);
		const node = el('section', 'bp-panel bp-w' + LAYOUT[row][id] + (row === 0 ? ' bp-compact' : ''),
			el('h5', '', ...title), collapseButton(id), el('div', 'bp-content', ...content), heightHandle(row),
			index < Object.keys(LAYOUT[row]).length - 1 ? widthHandle(row, index) : null
		);

		node.dataset.row = row;
		node.dataset.panel = id;
		node.classList.toggle('bp-collapsed', sizes.collapsed.includes(id));
		node.style.setProperty('--bp-span', rowSpans(row)[index]);
		setHeight(node, sizes.heights[row]);

		return node;
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* Sizes of the panels                                                                                        */
	/* ---------------------------------------------------------------------------------------------------------- */

	// Reduces the panel to its title, or opens it again (drawn again: some charts need their size).
	function collapseButton(id) {
		const collapsed = sizes.collapsed.includes(id);
		const button = el('button', 'bp-collapse', collapsed ? '+' : '\u2013');

		button.type = 'button';
		button.title = collapsed ? 'Expand' : 'Collapse';
		button.setAttribute('aria-label', button.title);
		button.setAttribute('aria-expanded', String(!collapsed));
		button.addEventListener('click', () => {
			sizes.collapsed = collapsed ? sizes.collapsed.filter((other) => other !== id) : [...sizes.collapsed, id];
			saveSizes();
			render(last_data);
			dom.body.querySelector('.bp-panel[data-panel="' + id + '"] > .bp-collapse').focus({preventScroll: true});
		});

		return button;
	}

	function rowSpans(row) {
		return sizes.spans[row] || Object.values(LAYOUT[row]);
	}

	function rowPanels(row) {
		return [...dom.body.querySelectorAll('.bp-panel[data-row="' + row + '"]')];
	}

	function setHeight(node, height) {
		node.classList.toggle('bp-sized', Boolean(height));
		node.style.setProperty('--bp-height', height ? height + 'px' : 'auto');
	}

	// Right side of a panel: moves the border with the next one.
	function widthHandle(row, index) {
		return handle('bp-size-x', () => {
			const start = rowSpans(row);
			const total = start[index] + start[index + 1];
			const column = (dom.body.clientWidth + GAP) / COLUMNS;

			return (dx) => {
				const spans = [...start];

				spans[index] = Math.max(MIN_COLUMNS, Math.min(total - MIN_COLUMNS,
					start[index] + Math.round(dx / column)
				));
				spans[index + 1] = total - spans[index];
				sizes.spans[row] = spans;
				rowPanels(row).forEach((node, i) => node.style.setProperty('--bp-span', spans[i]));
			};
		}, () => delete sizes.spans[row]);
	}

	// Lower side of a panel: height of the whole row.
	function heightHandle(row) {
		return handle('bp-size-y', () => {
			const start = Math.max(...rowPanels(row).map((node) => node.getBoundingClientRect().height));

			return (dx, dy) => {
				sizes.heights[row] = Math.max(MIN_HEIGHT, Math.round(start + dy));
				rowPanels(row).forEach((node) => setHeight(node, sizes.heights[row]));
			};
		}, () => delete sizes.heights[row]);
	}

	// start() is called when the drag begins and returns the function called while it goes on.
	function handle(class_name, start, reset) {
		const node = el('div', class_name);
		const done = () => {
			saveSizes();
			render(last_data);
		};

		node.title = 'Drag to resize, double click to reset';
		node.addEventListener('dblclick', () => {
			reset();
			done();
		});
		node.addEventListener('pointerdown', (e) => {
			if (e.button !== 0) {
				return;
			}

			let move = null;

			e.preventDefault();
			hideTip();
			hidePop();
			node.classList.add('bp-dragging');
			trackPointer(e, (dx, dy) => {
				move = move || start();
				move(dx, dy);
			}, () => {
				node.classList.remove('bp-dragging');

				if (move) {
					done();
				}
			});
		});

		return node;
	}

	/*
	 * Follows the mouse until the button is released: move(dx, dy, event) from the first real movement on, then
	 * end(canceled).
	 */
	function trackPointer(down, move, end) {
		const onMove = (e) => {
			const dx = e.clientX - down.clientX;
			const dy = e.clientY - down.clientY;

			if (dragging || Math.abs(dx) > 4 || Math.abs(dy) > 4) {
				dragging = true;
				move(dx, dy, e);
			}
		};
		const stop = (canceled, released = true) => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onCancel);
			window.removeEventListener('keydown', onKey, true);

			if (dragging) {
				// The click that follows the drag is not a click on the value.
				const block = (e) => {
					e.stopPropagation();
					e.preventDefault();
				};

				const unblock = () => window.setTimeout(() => window.removeEventListener('click', block, true), 0);

				window.addEventListener('click', block, true);

				if (released) {
					unblock();
				}
				else {
					window.addEventListener('pointerup', unblock, {once: true});
				}
			}

			dragging = false;
			end(canceled);
		};
		const onUp = () => stop(false);
		const onCancel = () => stop(true);
		const onKey = (e) => {
			if (e.key === 'Escape') {
				stop(true, false);
			}
		};

		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onCancel);
		window.addEventListener('keydown', onKey, true);
	}

	// Kept in the browser. Anything that does not fit the current layout is ignored.
	function readSizes() {
		try {
			const saved = JSON.parse(window.localStorage.getItem(LAYOUT_KEY)) || {};

			LAYOUT.forEach((panels, row) => {
				const spans = (saved.spans || {})[row];
				const height = (saved.heights || {})[row];

				if (Array.isArray(spans) && spans.length === Object.keys(panels).length
						&& spans.every((span) => Number.isInteger(span) && span >= MIN_COLUMNS)
						&& sum(spans) === COLUMNS) {
					sizes.spans[row] = spans;
				}

				if (Number.isFinite(height) && height >= MIN_HEIGHT) {
					sizes.heights[row] = height;
				}
			});

			if (Array.isArray(saved.collapsed)) {
				sizes.collapsed = LAYOUT.flatMap((panels) => Object.keys(panels)).filter((id) => saved.collapsed.includes(id));
			}
		}
		catch (e) {
			// Not available or not valid.
		}
	}

	function saveSizes() {
		try {
			window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(sizes));
		}
		catch (e) {
			// Not available.
		}
	}

	function empty(text) {
		return el('div', 'bp-empty', text);
	}

	function swatch(color) {
		const node = el('span', 'bp-swatch');

		node.style.background = color;

		return node;
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* Panels: counters                                                                                           */
	/* ---------------------------------------------------------------------------------------------------------- */

	function statisticsTable(data) {
		const events = data.events;
		const rows = [
			[data.history ? 'New problems' : 'Problems', events.new, 'bp-strong'],
			...(data.history
				? [['Resolved', events.resolved, ''], ['Unresolved', events.unresolved, '']]
				: []
			),
			['Acknowledged', data.show_acknowledged ? events.acknowledged : null, '',
				events.acknowledged ? ackAction() : null
			],
			...(data.history ? [['Closed', events.closed, '']] : []),
			['Suppressed', data.show_suppressed ? events.suppressed : null, ''],
			['Symptoms', data.show_symptoms ? events.symptoms : null, ''],
			['Hosts with problems', data.hosts, 'bp-strong']
		];

		return el('table', 'bp-table', el('tbody', '', ...rows.map(([label, count, class_name, action]) => {
			const row = el('tr', class_name, el('td', '', label),
				el('td', 'bp-num' + (count === null ? ' bp-dim' : ''), count === null ? 'not selected' : String(count))
			);

			if (count === null) {
				interactive(row, [label, 'Not included by the filter of the page']);
			}
			else if (action) {
				interactive(row, [label, plural(count, 'problem')], action);
			}

			return row;
		})));
	}

	function limitNote(data) {
		return data.truncated
			? interactive(el('div', 'bp-note bp-limit', '\u26a0 Search limit: newest ' + data.limit),
				['Search limit reached', 'Only the newest ' + data.limit + ' problems are counted.',
					'Narrow the filter' + (data.history ? ' or the period' : '') + ' for complete figures.'
				]
			)
			: null;
	}

	function severitiesTable(data) {
		const total = data.events.new;
		const max = Math.max(1, ...data.severities.map((item) => item.new));
		const head = el('tr', '', el('th'), el('th', 'bp-num', 'Problems'), el('th', 'bp-bar-cell'),
			unresolvedHead()
		);
		const rows = SEVERITIES_DESC.map((severity) => {
			const {new: count, unresolved} = data.severities[severity];
			const row = el('tr', count ? '' : 'bp-dim',
				el('td', '', swatch(severity_colors[severity]), severity_names[severity]),
				el('td', 'bp-num', String(count)),
				barCell(count, max, severity), unresolvedCell({unresolved})
			);

			return count
				? interactive(row, [severity_names[severity],
					problems(count) + ' (' + percent(count, total) + ')',
					...(data.history ? [unresolved + ' unresolved'] : [])
				], severityAction(severity))
				: row;
		});

		return el('table', 'bp-table bp-severity', el('thead', '', head), el('tbody', '', ...rows));
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* Panels: time                                                                                               */
	/* ---------------------------------------------------------------------------------------------------------- */

	// History: resolved and unresolved problems; otherwise all together.
	function durationsChart(bands, history) {
		const max = Math.max(1, ...bands.map((band) => band.resolved + band.unresolved));
		const columns = bands.map((band, i) => {
			const total = band.resolved + band.unresolved;
			const bar = el('div', 'bp-dur-bar');

			for (const key of ['unresolved', 'resolved']) {
				if (band[key]) {
					const part = el('div', 'bp-dur-' + (history ? key : 'resolved'));

					part.style.flexGrow = band[key];
					bar.append(part);
				}
			}

			// Visible even when small compared with the others.
			bar.style.height = total ? 'max(3px, ' + total / max * 100 + '%)' : '0';

			return interactive(
				el('div', 'bp-dur', el('div', 'bp-dur-plot', el('span', 'bp-dur-count', total ? String(total) : ''), bar),
					el('div', 'bp-dur-label', el('b', '', DURATION_LABELS[i][0]), DURATION_LABELS[i][1])
				),
				[DURATION_LABELS[i].join(' '), plural(total, 'problem'), ...(history
					? [band.resolved + ' resolved', band.unresolved + ' unresolved (time passed until now)']
					: []
				)]
			);
		});

		return [
			el('div', 'bp-durations', ...columns),
			history
				? el('div', 'bp-legend',
					el('span', '', el('span', 'bp-swatch bp-dur-resolved'), 'Resolved'),
					el('span', '', el('span', 'bp-swatch bp-dur-unresolved'), 'Unresolved')
				)
				: null
		];
	}

	function timelineChart(timeline) {
		const items = timeline.items;
		// The panel has 30px of padding and border.
		const width = Math.max(500, dom.body.clientWidth - 30);
		// Height set by the user: what is left by the padding, the title and the legend.
		const height = sizes.heights[1] ? Math.max(130, sizes.heights[1] - 92) : 260;
		const left = 44;
		const bottom = 40;
		const top = 10;
		const plot_width = width - left - 6;
		const plot_height = height - top - bottom;
		const scale = niceScale(Math.max(...items.map((item) => sum(item.severities))), 5);
		const y = (value) => top + plot_height * (1 - value / scale.top);
		const step = plot_width / items.length;
		const bar_width = Math.min(48, Math.max(2, step - Math.min(8, step * 0.25)));
		const chart = svg('svg', {viewBox: '0 0 ' + width + ' ' + height, class: 'bp-chart bp-timeline', role: 'group'});

		// 1 unit = 1 pixel.
		chart.style.maxHeight = 'none';

		for (const value of scale.values) {
			chart.append(
				svg('line', {x1: left, x2: width - 6, y1: y(value), y2: y(value), class: value ? 'bp-grid-line' : 'bp-axis'}),
				svg('text', {x: left - 8, y: y(value) + 4, class: 'bp-tick', 'text-anchor': 'end'}, String(value))
			);
		}

		// About one label every 85 units.
		const label_step = Math.max(1, Math.ceil(85 / step));
		let last_day = null;
		let day = null;

		items.forEach((item, i) => {
			const x = left + step * i;
			const total = sum(item.severities);
			const bar = svg('g');
			let base = 0;

			day = item.day || day;
			bar.append(svg('rect', {x, y: top, width: step, height: plot_height, class: 'bp-hit'}));

			item.severities.forEach((count, severity) => {
				if (count) {
					bar.append(svg('rect', {
						x: x + (step - bar_width) / 2,
						y: y(base + count),
						width: bar_width,
						// 1 unit of gap between the segments.
						height: Math.max(1, y(base) - y(base + count) - (base ? 1 : 0)),
						fill: severity_colors[severity]
					}));
					base += count;
				}
			});

			interactive(bar, [interval(item, item), problems(total), ...unresolvedTip(item), ...SEVERITIES_DESC
				.filter((severity) => item.severities[severity])
				.map((severity) => severity_names[severity] + ': ' + item.severities[severity])
			], total ? periodAction(item, item) : null, false);

			const leave = () => {
				window.clearTimeout(pop_open_timer);
				hidePopSoon();
			};

			bar.addEventListener('mouseenter', () => showPopSoon(bar, item));
			bar.addEventListener('mouseleave', leave);
			bar.addEventListener('focus', () => {
				if (bar.matches(':focus-visible')) {
					showPopSoon(bar, item);
				}
			});
			bar.addEventListener('blur', leave);

			chart.append(bar);

			if (i % label_step === 0 && x + step / 2 < width - 30) {
				const label = {x: x + step / 2, class: 'bp-tick', 'text-anchor': 'middle'};

				chart.append(svg('text', {...label, y: height - bottom + 17}, item.short));

				if (day !== null && day !== last_day) {
					chart.append(svg('text', {...label, y: height - bottom + 32}, day));
					last_day = day;
				}
			}
		});

		addZoom(chart, items, {width, left, step, top, plot_height});

		return chart;
	}

	// Drag on the timeline: the time selector gets the interval of the bars touched (History), otherwise only the timeline is zoomed.
	function addZoom(chart, items, {width, left, step, top, plot_height}) {
		const indexAt = (e) => {
			const rect = chart.getBoundingClientRect();
			const x = (e.clientX - rect.left) * width / rect.width;

			return Math.max(0, Math.min(items.length - 1, Math.floor((x - left) / step)));
		};

		chart.addEventListener('pointerdown', (down) => {
			if (down.button !== 0 || down.pointerType === 'touch') {
				return;
			}

			const start = indexAt(down);
			const area = svg('rect', {y: top, height: plot_height, class: 'bp-zoom'});
			let range = null;

			hidePop();
			// No text selection.
			down.preventDefault();

			trackPointer(down, (dx, dy, e) => {
				const end = indexAt(e);
				const first = Math.min(start, end);
				const last = Math.max(start, end);

				range = [items[first], items[last]];
				area.setAttribute('x', left + step * first);
				area.setAttribute('width', step * (last - first + 1));
				chart.append(area);
				showTip([interval(...range),
					problems(sum(items.slice(first, last + 1).map((item) => sum(item.severities)))),
					'Esc to cancel'
				], e.clientX, e.clientY);
			}, (canceled) => {
				area.remove();

				if (range) {
					hideTip();

					if (!canceled) {
						(periodAction(...range) || (() => zoomTimeline({from: range[0].from, to: range[1].to})))();
					}
				}
			});
		});
	}

	// Without a period, or with the one of a saved filter: only the timeline. Back undoes it, as the other clicks.
	function zoomTimeline(range) {
		const parts = filterParts();
		const before = zoom;

		if (parts) {
			pushUndo({
				form: parts.form,
				undo: () => {
					zoom = before;
					load();
				},
				apply: false
			});
		}

		zoom = range;
		load();
	}

	function zoomReset() {
		if (!zoom) {
			return null;
		}

		const button = el('button', 'bp-zoom-reset', 'Reset zoom');

		button.type = 'button';
		button.addEventListener('click', () => zoomTimeline(null));

		return button;
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* List of the problems of a bar (native table), while the mouse is on the bar or on the list                 */
	/* ---------------------------------------------------------------------------------------------------------- */

	function showPopSoon(bar, item) {
		window.clearTimeout(pop_open_timer);

		if (bar === pop_bar) {
			window.clearTimeout(pop_close_timer);
		}
		else {
			pop_open_timer = window.setTimeout(() => showPop(bar, item), POP_OPEN);
		}
	}

	function hidePopSoon() {
		window.clearTimeout(pop_close_timer);

		pop_close_timer = window.setTimeout(() => {
			// Menus and hints opened from the list are elsewhere in the page.
			if (pop_bar && [pop_bar, dom.pop, ...document.querySelectorAll('.menu-popup, .overlay-dialogue')]
					.some((node) => node.matches(':hover'))) {
				hidePopSoon();
			}
			else {
				closePop();
			}
		}, POP_CLOSE);
	}

	function hidePop() {
		window.clearTimeout(pop_open_timer);
		closePop();
	}

	// The list of another bar can be about to open.
	function closePop() {
		window.clearTimeout(pop_close_timer);

		pop_bar = null;

		if (dom) {
			dom.pop.hidden = true;
			dom.pop.replaceChildren();
		}
	}

	function showPop(bar, item) {
		if (!active || dragging || !bar.isConnected) {
			return;
		}

		hidePop();
		pop_bar = bar;
		drawPop(bar, item, null);

		if (!item.eventids.length) {
			return;
		}

		// Kept until the next statistics.
		item.list = item.list || fetch('zabbix.php?action=bigpicture.problems', {
			method: 'POST',
			body: new URLSearchParams(item.eventids.map((eventid) => ['eventids[]', eventid]))
		})
			.then((response) => response.json())
			.then((data) => {
				if (data.error) {
					throw new Error(typeof data.error === 'string' ? data.error : (data.error.title || 'Error'));
				}

				return data;
			});

		item.list
			.then((data) => {
				if (pop_bar === bar) {
					drawPop(bar, item, data);
				}
			})
			.catch((error) => {
				console.warn(LOG, error);
				item.list = null;

				if (pop_bar === bar) {
					drawPop(bar, item, {error: error.message || 'Cannot read the problems.'});
				}
			});
	}

	// Totals at once, the list when it arrives (data null = not yet).
	function drawPop(bar, item, data) {
		const total = sum(item.severities);

		dom.pop.replaceChildren(el('div', 'bp-pop-head',
			el('span', '', ...boldDates(item)), el('span', '', [problems(total), ...(total ? unresolvedTip(item) : [])].join(', ')),
			...SEVERITIES_DESC.filter((severity) => item.severities[severity]).map((severity) => el('span', '',
				swatch(severity_colors[severity]), severity_names[severity] + ': ' + item.severities[severity]
			))
		));

		dom.pop.classList.toggle('bp-pop-list', Boolean(data && data.html));

		if (!total) {
			// Only the interval.
		}
		else if (!data) {
			dom.pop.append(el('div', 'bp-dim', 'Loading\u2026'));
		}
		else if (data.error) {
			dom.pop.append(el('div', 'red', data.error));
		}
		else {
			dom.pop.append(problemsTable(data));

			if (total > item.eventids.length) {
				dom.pop.append(el('div', 'bp-note', 'Newest ' + item.eventids.length + ' of ' + total));
			}
		}

		placePop(bar);
	}

	/*
	 * HTML of the native table: Time, Info, Host, Problem, Operational data, Duration, Update, Actions, Tags. The recovery
	 * time and the status are added after the time, the tags are dropped.
	 */
	function problemsTable(data) {
		const list = el('div');

		list.innerHTML = data.html;

		list.querySelectorAll('tr').forEach((row) => {
			if (row.cells.length !== 9) {
				return;
			}

			const is_head = row.parentNode.tagName === 'THEAD';
			const extra = is_head ? data.labels : data.rows[row.sectionRowIndex];

			if (!extra) {
				return;
			}

			const status = el(row.cells[0].localName);

			// HTML of a native span.
			status.innerHTML = extra.status;

			if (extra.duration) {
				row.cells[5].textContent = extra.duration;
			}

			row.cells[8].remove();
			row.cells[0].after(el(row.cells[0].localName, is_head ? '' : 'nowrap', extra.time), status);
		});

		return list;
	}

	function placePop(bar) {
		// Next to the bars, where the mouse gets without crossing the other ones: below them, or above.
		const area = bar.querySelector('.bp-hit').getBoundingClientRect();
		const below = window.innerHeight - area.bottom - 8;
		const above = area.top - 8;

		dom.pop.hidden = false;
		// Not under the main menu or the side panel.
		const view = dom.body.getBoundingClientRect();
		const right = Math.min(view.right, document.documentElement.clientWidth - 8);

		dom.pop.style.left = dom.pop.style.top = '0';
		dom.pop.style.maxWidth = Math.min(1300, right - view.left) + 'px';

		// Not the height of the content: the side must not change when the list arrives.
		const is_below = below >= 300 || below >= above;

		dom.pop.style.maxHeight = Math.min(480, is_below ? below : above) + 'px';

		const {offsetWidth: width, offsetHeight: height} = dom.pop;

		dom.pop.style.left = Math.max(view.left, Math.min(area.left + area.width / 2 - width / 2, right - width)) + 'px';
		dom.pop.style.top = (is_below ? area.bottom : area.top - height) + 'px';
	}

	// Interval of a bar, with the dates in bold.
	function boldDates(item) {
		return interval(item, item).split(' \u2013 ').flatMap((text, i) => {
			const date = i ? item.date_to : item.date;
			const parts = !item.date
				? [el('b', '', text)]
				: (text.startsWith(date) ? [el('b', '', date), text.slice(date.length)] : [text]);

			return i ? [' \u2013 ', ...parts] : parts;
		});
	}

	// Days: only one label when the interval starts and ends on the same day. Hours: only one date.
	function interval(first, last) {
		if (first.label === last.label_to) {
			return first.label;
		}

		return first.label + ' \u2013 ' + (first.date && first.date === last.date_to ? last.time_to : last.label_to);
	}

	function severityLegend(severities) {
		return el('div', 'bp-legend', ...SEVERITIES_DESC
			.filter((severity) => severities[severity].new)
			.map((severity) => el('span', '', swatch(severity_colors[severity]), severity_names[severity]))
		);
	}

	function barRow(label, count, max, color, last = null) {
		const bar = el('span', 'bp-bar');

		bar.style.width = count ? 'max(2px, ' + count / max * 100 + '%)' : '0';
		bar.style.background = color;

		return el('div', 'bp-row' + (count ? '' : ' bp-dim'),
			el('span', 'bp-row-label', label), el('span', 'bp-track', bar), el('span', 'bp-row-count', String(count)),
			...(last ? [last] : [])
		);
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* Panels: radial charts                                                                                      */
	/* ---------------------------------------------------------------------------------------------------------- */

	// Angle 0 is at the top, clockwise.
	function polar(cx, cy, radius, angle) {
		return [cx + radius * Math.sin(angle), cy - radius * Math.cos(angle)];
	}

	function sector(cx, cy, r0, r1, a0, a1) {
		const large = a1 - a0 > Math.PI ? 1 : 0;
		const point = (radius, angle) => polar(cx, cy, radius, angle).map((value) => value.toFixed(2)).join(' ');

		return 'M' + point(r0, a0) + ' L' + point(r1, a0)
			+ ' A' + r1 + ' ' + r1 + ' 0 ' + large + ' 1 ' + point(r1, a1)
			+ ' L' + point(r0, a1)
			+ ' A' + r0 + ' ' + r0 + ' 0 ' + large + ' 0 ' + point(r0, a0) + ' Z';
	}

	// A full circle cannot be drawn with one arc.
	function sectorAngles(i, count, gap) {
		const step = 2 * Math.PI / count;
		const margin = count === 1 ? 0.001 : Math.min(gap, step * 0.1);

		return {from: step * i + margin, to: step * (i + 1) - margin, middle: step * (i + 0.5)};
	}

	function anchor(angle) {
		const side = Math.sin(angle);

		return Math.abs(side) < 0.1 ? 'middle' : (side > 0 ? 'start' : 'end');
	}

	function hostGroupsChart(groups) {
		const items = groups.items;

		if (!items.length) {
			return [empty('No host groups')];
		}

		const cx = 360;
		const cy = 155;
		const inner = 26;
		const outer = 118;
		const scale = niceScale(items[0].count, 4);
		const radius = (value) => inner + (outer - inner) * value / scale.top;
		const chart = svg('svg', {viewBox: '0 0 720 310', class: 'bp-chart bp-radial', role: 'group'});

		for (const value of scale.values) {
			chart.append(svg('circle', {cx, cy, r: radius(value), class: value ? 'bp-grid-line' : 'bp-axis'}));
		}

		items.forEach((item, i) => {
			const angles = sectorAngles(i, items.length, 0.03);
			const mark = svg('g');
			let base = 0;

			mark.append(svg('path', {d: sector(cx, cy, inner, outer, angles.from, angles.to), class: 'bp-hit'}));

			item.severities.forEach((count, severity) => {
				if (count) {
					mark.append(svg('path', {
						d: sector(cx, cy, radius(base), radius(base + count), angles.from, angles.to),
						fill: severity_colors[severity],
						class: 'bp-sector'
					}));
					base += count;
				}
			});

			const [x, y] = polar(cx, cy, outer + 12, angles.middle);
			const [x0, y0] = polar(cx, cy, outer, angles.middle);
			const [x1, y1] = polar(cx, cy, outer + 6, angles.middle);

			mark.append(
				svg('line', {x1: x0, y1: y0, x2: x1, y2: y1, class: 'bp-axis'}),
				svg('text', {x, y: y + 4, class: 'bp-label', 'text-anchor': anchor(angles.middle)},
					cutStart(item.name, 28) + ' (' + item.count + ')'
				)
			);

			interactive(mark, [item.name, problems(item.count), ...SEVERITIES_DESC
				.filter((severity) => item.severities[severity])
				.map((severity) => severity_names[severity] + ': ' + item.severities[severity])
			], multiselectAction('groupids_', {id: item.groupid, name: item.name}));
			chart.append(mark);
		});

		for (const value of scale.values) {
			chart.append(svg('text', {x: cx - 5, y: cy - radius(value) + 4, class: 'bp-tick bp-halo', 'text-anchor': 'end'},
				String(value)
			));
		}

		return [chart, groups.total > items.length
			? el('div', 'bp-note', 'Top ' + items.length + ' of ' + groups.total + ' host groups')
			: null
		];
	}

	function componentChart(values, tag) {
		if (!values.length) {
			return [empty('No problems with the tag "' + tag + '"')];
		}

		// More values than colors: the last ones together.
		const items = values.length > SERIES
			? [...values.slice(0, SERIES), {
				value: 'Other',
				other: values.slice(SERIES),
				count: sum(values.slice(SERIES).map((item) => item.count))
			}]
			: values;

		const total = sum(values.map((item) => item.count));
		const max = Math.max(...items.map((item) => item.count));
		const cx = 260;
		const cy = 130;
		const inner = 18;
		const outer = 82;
		const color = (item, i) => item.other ? 'var(--bp-other)' : 'var(--bp-series-' + (i + 1) + ')';
		const name = (item) => item.value === '' ? '(empty)' : item.value;
		const tip = (item) => item.other
			? [plural(item.other.length, 'other value'), item.count + ' (' + percent(item.count, total) + ')',
				...item.other.slice(0, 10).map((other) => name(other) + ': ' + other.count)
			]
			: [tag + ': ' + name(item), item.count + ' (' + percent(item.count, total) + ')'];
		const action = (item) => item.other ? null : tagAction(tag, item.value);
		const chart = svg('svg', {viewBox: '0 0 520 260', class: 'bp-chart bp-radial', role: 'group'});

		items.forEach((item, i) => {
			const angles = sectorAngles(i, items.length, 0.02);
			// The area is proportional to the value.
			const radius = Math.max(inner + 3, Math.sqrt(inner ** 2 + (outer ** 2 - inner ** 2) * item.count / max));
			const [x0, y0] = polar(cx, cy, radius + 2, angles.middle);
			const [x1, y1] = polar(cx, cy, outer + 14, angles.middle);
			const [x, y] = polar(cx, cy, outer + 20, angles.middle);
			const label = svg('text', {x, y: y - 2, class: 'bp-label', 'text-anchor': anchor(angles.middle)},
				cut(name(item), 20)
			);

			label.append(svg('tspan', {x, dy: 15, class: 'bp-tick'}, item.count + ' (' + percent(item.count, total) + ')'));

			const mark = svg('g', {},
				svg('line', {x1: x0, y1: y0, x2: x1, y2: y1, class: 'bp-axis'}),
				svg('path', {d: sector(cx, cy, inner, radius, angles.from, angles.to), style: 'fill: ' + color(item, i),
					class: 'bp-sector'
				}),
				label
			);

			chart.append(interactive(mark, tip(item), action(item)));
		});

		const legend = el('div', 'bp-legend bp-legend-side bp-scroll', ...items.map((item, i) => interactive(
			el('span', '', swatch(color(item, i)), name(item) + ' (' + item.count + ')'), tip(item), action(item)
		)));

		return [el('div', 'bp-split', chart, legend)];
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* Panels: lists                                                                                              */
	/* ---------------------------------------------------------------------------------------------------------- */

	function barCell(count, max, severity) {
		const bar = el('span', 'bp-bar');

		bar.style.width = count ? 'max(2px, ' + count / max * 100 + '%)' : '0';
		bar.style.background = severity_colors[severity];

		return el('td', 'bp-bar-cell', bar);
	}

	function triggersTable(triggers) {
		const max = Math.max(1, ...triggers.map((trigger) => trigger.count));
		const head = el('tr', '', el('th', 'bp-host', 'Host'), el('th', '', 'Trigger'), el('th', 'bp-num', 'Problems'),
			el('th', 'bp-bar-cell'), unresolvedHead()
		);
		const rows = triggers.map((trigger) => {
			const hosts = trigger.hosts.join(', ');
			const row = el('tr', '', el('td', 'bp-cut', hosts), el('td', 'bp-cut', trigger.name),
				el('td', 'bp-num', String(trigger.count)), barCell(trigger.count, max, trigger.severity),
				unresolvedCell(trigger)
			);

			return interactive(row,
				[hosts + ': ' + trigger.name, problems(trigger.count), ...unresolvedTip(trigger), severity_names[trigger.severity]],
				multiselectAction('triggerids_', {
					id: trigger.triggerid,
					name: trigger.name,
					prefix: (trigger.hosts[0] || '') + ': '
				})
			);
		});

		return el('table', 'bp-table bp-triggers', el('thead', '', head), el('tbody', '', ...rows));
	}

	// The name opens the native host menu, the number and the bar filter the list.
	function hostsTable(hosts) {
		const max = Math.max(1, ...hosts.map((host) => host.count));
		const head = el('tr', '', el('th', '', 'Host'), el('th', 'bp-num', 'Problems'), el('th', 'bp-bar-cell'),
			unresolvedHead()
		);
		const rows = hosts.map((host) => {
			const link = el('a', 'link-action', host.name);
			const tip = [host.name, problems(host.count), ...unresolvedTip(host), 'Highest severity: ' + severity_names[host.severity]];
			const action = multiselectAction('hostids_', {id: host.hostid, name: host.name});
			const bar = interactive(barCell(host.count, max, host.severity), tip, action);

			link.href = 'javascript:void(0)';
			link.setAttribute('data-menu-popup', JSON.stringify(host.menu));
			link.setAttribute('aria-expanded', 'false');
			link.setAttribute('aria-haspopup', 'true');

			// One keyboard stop per host: the number.
			bar.removeAttribute('tabindex');

			return el('tr', '', el('td', 'bp-cut', link),
				interactive(el('td', 'bp-num', String(host.count)), tip, action), bar,
				unresolvedCell(host)
			);
		});

		return el('table', 'bp-table', el('thead', '', head), el('tbody', '', ...rows));
	}

	function actionsTable(actions) {
		if (!actions.length) {
			return empty('No actions for these problems');
		}

		const columns = [['sent', 'Ok/Sent', 'green'], ['failed', 'Failed', 'red'], ['in_progress', 'In progress', 'orange']];
		const head = el('tr', '', el('th'), ...columns.map(([, label, color]) => el('th', 'bp-num ' + color, label)));
		const rows = actions.map((action) => el('tr', '', el('td', 'bp-wrap', action.name),
			...columns.map(([key, , color]) => el('td', 'bp-num ' + color, String(action[key])))
		));

		return el('div', 'bp-scroll',
			el('table', 'bp-table bp-actions', el('thead', '', head), el('tbody', '', ...rows))
		);
	}

	// Accordion: a click on the tag name shows / hides its values.
	function tagsList(tags) {
		if (!tags.length) {
			return empty('No tags');
		}

		const max = Math.max(...tags.map((tag) => Math.max(...tag.values.map((item) => item.count))));
		const unresolved = (text) => last_data.history ? el('span', 'bp-row-count', String(text)) : null;
		const list = el('div', 'bp-bars bp-tags bp-scroll',
			el('div', 'bp-row bp-tags-head', el('span', 'bp-row-label', 'Tag'), el('span', 'bp-row-count', 'Problems'),
				unresolved('Unresolved')
			)
		);

		tags.forEach((tag, i) => {
			const values = el('div', 'bp-tag-values');
			const header = el('div', 'bp-row bp-tag bp-link', el('span', 'bp-row-label', tag.tag),
				el('span', 'bp-row-count', String(tag.count)), unresolved(tag.unresolved)
			);

			const isOpen = () => tag_states.has(tag.tag) ? tag_states.get(tag.tag) : i === 0;

			const update = () => {
				const open = isOpen();

				values.hidden = !open;
				header.setAttribute('aria-expanded', String(open));
			};

			const toggleTag = () => {
				tag_states.set(tag.tag, !isOpen());
				update();
			};

			header.setAttribute('role', 'button');
			header.setAttribute('tabindex', '0');
			header.addEventListener('click', toggleTag);
			header.addEventListener('keydown', (e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					toggleTag();
				}
			});

			for (const item of tag.values) {
				const name = item.value === '' ? '(empty)' : item.value;

				values.append(interactive(
					barRow(name, item.count, max, severity_colors[item.severity], unresolved(item.unresolved)),
					[tag.tag + ': ' + name, problems(item.count), ...unresolvedTip(item),
						'Highest severity: ' + severity_names[item.severity]
					],
					tagAction(tag.tag, item.value)
				));
			}

			if (tag.total > tag.values.length) {
				values.append(el('div', 'bp-note', '+ ' + plural(tag.total - tag.values.length, 'more value')));
			}

			update();
			list.append(header, values);
		});

		return list;
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* Filter of the page                                                                                         */
	/*                                                                                                            */
	/* Each function returns the action of a click, or null when the native filter cannot express that value on    */
	/* top of the current filter.                                                                                 */
	/* ---------------------------------------------------------------------------------------------------------- */

	// Form of the selected filter tab and the Apply button.
	function filterParts() {
		for (const label of document.querySelectorAll('.tabfilter-container .tabfilter-item-label.selected')) {
			const content = label.dataset.target ? document.getElementById(label.dataset.target) : null;
			const form = content ? content.querySelector('form') : null;

			if (form && form.querySelector('[name="show"]')) {
				const apply = document.querySelector('.tabfilter-container button[name="filter_apply"]');

				return apply ? {form, apply} : null;
			}
		}

		return null;
	}

	/*
	 * The action is available if check(form) is true. set(form) changes the fields before Apply and returns the function
	 * that restores them (same fields only: the rest of the filter can change in the meantime).
	 */
	function filterAction(check, set) {
		const parts = filterParts();

		if (!parts || !check(parts.form)) {
			return null;
		}

		return () => {
			try {
				const undo = set(parts.form);

				pushUndo({form: parts.form, undo, apply: true});
				parts.apply.click();
			}
			catch (error) {
				console.warn(LOG, 'filter not applied', error);
			}
		};
	}

	/*
	 * Undo: Back in the browser. Each click adds an entry to the history, but on 8.0 the native list adds
	 * entries too (page number, without a state): any step that is not surely Forward undoes the last click.
	 */
	function historyIndex(state) {
		return state && typeof state === 'object' && Number.isInteger(state.bigpicture) ? state.bigpicture : 0;
	}

	function pushUndo(entry) {
		history_index++;
		window.history.pushState({...window.history.state, bigpicture: history_index}, '', window.location.href);
		undo_stack.push(entry);
	}

	// Only the filters of the selected filter tab.
	function checkUndoStack() {
		const parts = filterParts();

		if (parts && undo_stack.some((entry) => entry.form !== parts.form)) {
			undo_stack = [];
		}
	}

	function onPopState(index) {
		const forward = index > history_index;

		history_index = index || Math.max(0, history_index - 1);

		if (!active) {
			// Pages of the native list.
			return;
		}

		if (!forward && undo_stack.length) {
			runUndo(undo_stack.pop());
		}
		else if (index) {
			// Forward, or Back after a page reload: the URL gets the current filter again.
			runUndo(null);
		}
	}

	function runUndo(entry) {
		const parts = filterParts();

		if (!parts) {
			return;
		}

		try {
			if (entry && entry.form === parts.form) {
				entry.undo();
			}
		}
		catch (error) {
			console.warn(LOG, 'undo failed', error);
		}

		if (!entry || entry.apply) {
			parts.apply.click();
		}
	}

	function severityAction(severity) {
		const boxes = (form) => [...form.querySelectorAll('input[type="checkbox"][name^="severities["]')];

		return filterAction(
			(form) => {
				const own = boxes(form);
				const checked = own.filter((box) => box.checked);

				// Already the only one: the click would do nothing.
				return own.some((box) => box.value === String(severity))
					&& !(checked.length === 1 && checked[0].value === String(severity));
			},
			(form) => {
				const before = boxes(form).map((box) => box.checked);

				boxes(form).forEach((box) => box.checked = box.value === String(severity));

				return () => boxes(form).forEach((box, i) => box.checked = before[i]);
			}
		);
	}

	// Host groups, triggers: replaces the values of the field (the value comes from the problems already filtered).
	function multiselectAction(prefix, item) {
		const $ = window.jQuery;
		const field = (form) => form.querySelector('.multiselect[id^="' + prefix + '"]');

		if (!$ || typeof $.fn.multiSelect !== 'function') {
			return null;
		}

		return filterAction(
			(form) => {
				const node = field(form);

				if (!node) {
					return false;
				}

				const current = $(node).multiSelect('getData') || [];

				return !(current.length === 1 && String(current[0].id) === item.id);
			},
			(form) => {
				const set = (items) => {
					$(field(form)).multiSelect('clean');

					if (items.length) {
						$(field(form)).multiSelect('addData', items);
					}
				};
				const before = ($(field(form)).multiSelect('getData') || []).map((row) => ({...row}));

				set([item]);

				return () => set(before);
			}
		);
	}

	function tagRows(form) {
		return [...form.querySelectorAll('input[name^="tags["][name$="[tag]"]')].map((tag) => {
			const prefix = tag.name.slice(0, -'[tag]'.length);

			return {
				tag,
				operator: form.querySelector('z-select[name="' + prefix + '[operator]"]'),
				value: form.querySelector('[name="' + prefix + '[value]"]')
			};
		});
	}

	// Adds the condition "tag equals value".
	function tagAction(tag, value) {
		return filterAction(
			(form) => {
				const rows = tagRows(form).filter((row) => row.tag.value !== '');
				const evaltype = form.querySelector('[name="evaltype"]:checked');

				if (!form.querySelector('[name="tags_add"]') || !rows.length && !tagRows(form).length) {
					return false;
				}

				// "Or", or another condition on the same tag ("And/Or" combines them with Or): the list would grow.
				return !rows.length
					|| evaltype && evaltype.value !== TAG_EVAL_OR && !rows.some((row) => row.tag.value === tag);
			},
			(form) => {
				const isFree = (row) => row.tag.value === '' && (!row.value || row.value.value === '');

				if (!tagRows(form).some(isFree)) {
					form.querySelector('[name="tags_add"]').click();
				}

				const row = tagRows(form).find(isFree);

				if (!row || !row.operator || !row.value) {
					throw new Error('Tag row not found.');
				}

				row.tag.value = tag;
				const operator = row.operator.value;

				row.operator.value = TAG_EQUAL;
				row.value.value = value;

				return () => {
					const rows = tagRows(form);
					const own = rows.find((other) => other.tag.value === tag && other.operator.value === TAG_EQUAL
						&& other.value.value === value
					);

					if (!own) {
						return;
					}

					const remove = own.tag.closest('.form_row').querySelector('.element-table-remove');

					if (rows.length > 1 && remove) {
						remove.click();
					}
					else {
						own.tag.value = '';
						own.operator.value = operator;
						own.value.value = '';
					}
				};
			}
		);
	}

	function ackAction() {
		const set = (form, value) => {
			const radio = form.querySelector('[name="acknowledgement_status"][value="' + value + '"]');

			radio.checked = true;
			radio.dispatchEvent(new Event('change', {bubbles: true}));
		};

		return filterAction(
			(form) => {
				const current = form.querySelector('[name="acknowledgement_status"]:checked');

				return current && current.value === ACK_ALL;
			},
			(form) => {
				set(form, ACK_ACKNOWLEDGED);

				return () => set(form, ACK_ALL);
			}
		);
	}

	// Time selector: not with the "custom time period" of a saved filter, whose period is part of the filter.
	// From the start of a bar of the timeline to the end of another one.
	function periodAction(first, last) {
		const parts = filterParts();
		const $ = window.jQuery;
		const show = parts ? parts.form.querySelector('[name="show"]:checked') : null;
		const custom = parts ? parts.form.querySelector('[name="filter_custom_time"]') : null;

		if (!$ || typeof $.publish !== 'function' || !show || show.value !== SHOW_HISTORY
				|| !custom || custom.value === '1') {
			return null;
		}

		return () => {
			const [from, to] = ['from', 'to'].map((id) => document.querySelector('.tabfilter-container [id="' + id + '"]'));

			if (from && to) {
				const before = {from: from.value, to: to.value};

				pushUndo({
					form: parts.form,
					undo: () => $.publish('timeselector.rangechange', before),
					apply: false
				});
			}

			$.publish('timeselector.rangechange', {from: first.select_from, to: last.select_to});
		};
	}
})();
