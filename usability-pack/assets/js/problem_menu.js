/*
 * problem_menu: context menu of the problems. "History" is "History/Graphs", the items whose name is cut have a tooltip, section
 * "Problem" with "Update" and "Execute items now" (all the items of the trigger), for the users who can do it.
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

		const items = [];
		const actions = sections.findIndex(({label}) => label === up.text('Actions'));

		// Native section, with "Update problem" only.
		if (actions !== -1) {
			items.push(...sections[actions].items.map((item) => item.label === up.text('Update problem')
				? {...item, label: up.text('Update')}
				: item
			));
			sections.splice(actions, 1);
		}

		if (options.execute) {
			items.push({
				label: up.text('Execute items now'),
				clickCallback() {
					window.jQuery(this).closest('.menu-popup-top').menuPopup('close', null);
					executeNow(options.execute);
				}
			});
		}

		if (!items.length) {
			return;
		}

		const problem = sections.find(({label}) => label === up.text('Problem'));

		if (problem) {
			problem.items.unshift(...items);
		}
		else {
			// The user cannot change the rank of the problems. Native place: after "View" and "Configuration".
			const index = Math.max(...['View', 'Configuration']
				.map((name) => sections.findIndex(({label}) => label === up.text(name)))
			);

			sections.splice(index + 1, 0, {label: up.text('Problem'), items});
		}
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
