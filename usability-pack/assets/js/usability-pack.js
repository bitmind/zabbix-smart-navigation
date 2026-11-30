/*
 * Usability pack: helpers shared by the tweaks (loaded before them, when at least one is enabled).
 *
 * ASCII only: non-ASCII characters as \uXXXX.
 */
window.UsabilityPack = (function () {
	'use strict';

	const action = new URLSearchParams(window.location.search).get('action');
	const callbacks = [];
	let observer = null;

	function run(callback) {
		try {
			callback();
		}
		catch (error) {
			console.warn('[usability-pack]', error);
		}
	}

	return {
		// Action of the page ("latest.view").
		action,

		// Native label in the language of the user (strings listed in Module::STRINGS).
		text(string) {
			return typeof window.t === 'function' ? window.t(string) : string;
		},

		/*
		 * Calls the function now and every time the page changes (lists, menus and filters are drawn by scripts), before
		 * the change is painted. The function must change nothing when there is nothing left to do.
		 */
		onChange(callback) {
			callbacks.push(callback);
			run(callback);

			if (!observer) {
				observer = new MutationObserver(() => callbacks.forEach(run));
				observer.observe(document.documentElement, {childList: true, subtree: true});
			}
		},

		// Columns of the main list, 8.0 (datatable) and 7.0 (table; sortable columns are links): [{cell, label}, ...].
		headers(list) {
			return [...document.querySelectorAll(list.split(',').map((selector) => selector.trim())
				.flatMap((selector) => [
					selector + ' .datatable-header .datatable-cell-header',
					selector + ' > thead > tr > th'
				]).join(', ')
			)].map((cell) => ({
				cell,
				label: cell.querySelector('.name, .header-name') || cell.querySelector('a') || cell
			}));
		},

		// Text of a label: only its own text, without the icons and the sort arrow.
		ownText(label) {
			return [...label.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE)
				.map((node) => node.nodeValue).join('').trim();
		}
	};
})();
