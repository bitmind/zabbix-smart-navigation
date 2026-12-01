/*
 * host_menu_reports: section "Reports" in the context menu of the hosts: reports on the host, last 30 days, for the users who can
 * open them.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	// Page of the menu => label, parameters with the id of the host. The availability report of 8.0 and of 7.0.
	const REPORTS = {
		'action=availabilityreport.list': ['Availability', (id) => ({mode: 0, 'filter_hosts[]': id})],
		'report2.php': ['Availability', (id) => ({mode: 0, 'filter_hostids[]': id})],
		'action=toptriggers.list': ['Top triggers', (id) => ({'filter_hostids[]': id})],
		'action=auditlog.list': ['Audit log', (id) => ({filter_resourcetype: 4, filter_resourceid: id})]
	};

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	}
	else {
		init();
	}

	function init() {
		const native = window.getMenuPopupHost;

		if (typeof native !== 'function') {
			return;
		}

		window.getMenuPopupHost = function (options, ...args) {
			const sections = native.call(this, options, ...args);

			try {
				addReports(sections, options.hostid);
			}
			catch (error) {
				console.warn('[usability-pack]', error);
			}

			return sections;
		};
	}

	// After View and Configuration.
	function addReports(sections, hostid) {
		const items = Object.entries(REPORTS)
			.filter(([page]) => up.canOpen(page))
			.map(([page, [label, params]]) => ({label: up.text(label), url: up.reportUrl(page, params(hostid), 'now-30d')}));

		if (items.length) {
			const last = ['View', 'Configuration']
				.map((name) => sections.findIndex(({label}) => label === up.text(name)));

			sections.splice(Math.max(...last) + 1, 0, {label: up.text('Reports'), items});
		}
	}
})();
