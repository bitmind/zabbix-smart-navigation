/*
 * form_menu: context menu of the host (three dots) at the right of the tabs of its dialog, after the status of form_status.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	up.onChange(() => {
		for (const form of document.querySelectorAll('#host-form')) {
			const tabs = form.querySelector('.tabs-nav');

			if (!tabs || tabs.querySelector('.up-form-menu')) {
				continue;
			}

			const input = form.querySelector('input[name="hostid"]');

			// Not for a new host.
			if (input && Number(input.value) > 0) {
				tabs.classList.add('up-form-menu-tabs');
				tabs.append(draw(input.value));
			}
		}
	});

	// The native code opens the menu.
	function draw(hostid) {
		const item = document.createElement('li');
		const button = document.createElement('button');

		item.className = 'up-form-menu';
		item.setAttribute('role', 'presentation');
		button.type = 'button';
		button.className = 'btn-icon zi-more';
		button.dataset.menuPopup = JSON.stringify({type: 'host', data: {hostid}});
		button.setAttribute('aria-expanded', 'false');
		button.setAttribute('aria-haspopup', 'true');
		item.append(button);

		return item;
	}
})();
