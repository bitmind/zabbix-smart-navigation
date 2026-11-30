/*
 * host_form_status: in the host form (dialog or page), availability of the interfaces and discovery status at the right of the tabs.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	up.onChange(() => {
		const tabs = document.querySelector('#host-form #host-tabs > .tabs-nav:not(.up-host-tabs)');
		const hostid = tabs ? tabs.closest('form').querySelector('input[name="hostid"]') : null;

		if (!tabs) {
			return;
		}

		tabs.classList.add('up-host-tabs');

		// Not for a new host.
		if (hostid && Number(hostid.value) > 0) {
			load(tabs, hostid.value);
		}
	});

	function load(tabs, hostid) {
		fetch('zabbix.php?action=usabilitypack.hoststatus', {
			method: 'POST',
			body: new URLSearchParams({hostid})
		})
			.then((response) => response.json())
			.then((data) => {
				if (data.error) {
					throw new Error(typeof data.error === 'string' ? data.error : (data.error.title || 'Error'));
				}

				if (tabs.isConnected) {
					const item = document.createElement('li');

					item.className = 'up-host-status';
					item.setAttribute('role', 'presentation');
					// Native HTML.
					item.innerHTML = data.interfaces + data.discovery;
					tabs.append(item);
				}
			})
			.catch((error) => console.warn('[usability-pack]', error));
	}
})();
