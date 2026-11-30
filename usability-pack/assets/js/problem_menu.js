/*
 * problem_menu: context menu of the problems. "History" is "History/Graphs", the items whose name is cut have a tooltip, section
 * "Actions" with "Update problem" and "Execute now" (all the items of the trigger), for the users who can do it.
 *
 * The data of the menu is read through usabilitypack.menu: the native answer plus the items that can be executed.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	if (!up.page || !up.page.problem_menu) {
		return;
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	}
	else {
		init();
	}

	function init() {
		const native = window.getMenuPopupTrigger;
		const $ = window.jQuery;

		if (typeof native !== 'function' || !$) {
			return;
		}

		$.ajaxPrefilter((options) => {
			if (/[?&]action=menu\.popup(&|$)/.test(options.url) && /[?&]type=trigger(&|$)/.test(options.url)
					&& typeof options.data === 'string') {
				options.url = options.url.replace('action=menu.popup', 'action=usabilitypack.menu');

				// Native "Update problem": the server checks the permissions.
				if (/(^|&)data%5Beventid%5D=/.test(options.data)) {
					options.data += '&data%5Bshow_update_problem%5D=1';
				}
			}
		});

		window.getMenuPopupTrigger = function (options, ...args) {
			const sections = native.call(this, options, ...args);

			try {
				change(sections, options);
			}
			catch (error) {
				console.warn('[usability-pack]', error);
			}

			return sections;
		};

		for (const event of ['mouseover', 'focusin']) {
			// Capture: the native menu stops the events.
			document.addEventListener(event, addTooltip, true);
		}
	}

	function change(sections, options) {
		for (const section of sections) {
			for (const item of section.items) {
				if (item.label === up.text('History') && item.items) {
					item.label = up.text('History/Graphs');
				}
			}
		}

		if (!options.execute) {
			return;
		}

		let actions = sections.find(({label}) => label === up.text('Actions'));

		if (!actions) {
			// The native place: after "View".
			actions = {label: up.text('Actions'), items: []};
			sections.splice(sections.findIndex(({label}) => label === up.text('View')) + 1, 0, actions);
		}

		actions.items.push({
			label: up.text('Execute now'),
			clickCallback() {
				window.jQuery(this).closest('.menu-popup-top').menuPopup('close', null);
				executeNow(options.execute);
			}
		});
	}

	// Native action of Latest data: it checks the permissions again.
	function executeNow({itemids, csrf_token}) {
		fetch('zabbix.php?action=item.execute', {
			method: 'POST',
			headers: {'Content-Type': 'application/json'},
			body: JSON.stringify({itemids, [CSRF_TOKEN_NAME]: csrf_token})
		})
			.then((response) => response.json())
			.then((response) => {
				clearMessages();

				if ('error' in response) {
					addMessage(makeMessageBox('bad', [response.error.messages], response.error.title, true, true));
				}
				else if ('success' in response) {
					addMessage(makeMessageBox('good', [], response.success.title, true, false));
				}
			})
			.catch((error) => {
				console.warn('[usability-pack]', error);
				clearMessages();
				addMessage(makeMessageBox('bad', [], up.text('Unexpected server error.')));
			});
	}

	// Submenus ("History/Graphs", "Items"): full name of the items that are cut.
	function addTooltip(e) {
		const item = e.target instanceof Element ? e.target.closest('.menu-popup .menu-popup .menu-popup-item') : null;

		if (item) {
			const cut = item.scrollWidth > item.clientWidth;

			if (cut && item.title === '') {
				item.title = item.textContent.trim();
			}
			else if (!cut && item.title !== '') {
				item.removeAttribute('title');
			}
		}
	}
})();
