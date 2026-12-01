/*
 * menu_icons: icon before the titles of the host, item and problem context menus.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	const MENUS = ['host', 'item', 'trigger'];

	// Native title -> native icon.
	const ICONS = {
		'View': 'zi-eye',
		'Configuration': 'zi-wrench-alt',
		'Reports': 'zi-reports',
		'Links': 'zi-link-external',
		'Scripts': 'zi-command',
		'Actions': 'zi-play',
		// Native icons of symptoms and of suppressed problems.
		'Problem': 'zi-arrow-right-top',
		'Maintenance': 'zi-eye-off'
	};

	if (!up.page) {
		return;
	}

	up.onChange(() => {
		for (const menu of document.querySelectorAll('.menu-popup-top:not(.up-menu)')) {
			if (!menu.querySelector('li')) {
				continue;
			}

			menu.classList.add('up-menu');

			if (!MENUS.includes(openedMenu())) {
				continue;
			}

			for (const title of menu.querySelectorAll(':scope > li > h3')) {
				const name = Object.keys(ICONS).find((text) => title.textContent.trim() === up.text(text));

				if (name) {
					title.classList.add('up-menu-title', ICONS[name]);
				}
			}
		}
	});

	// Type of the menu: the element that opened it.
	function openedMenu() {
		const opener = document.querySelector('[data-menu-popup][aria-expanded="true"]');

		try {
			return opener ? JSON.parse(opener.dataset.menuPopup).type : null;
		}
		catch (e) {
			return null;
		}
	}
})();
