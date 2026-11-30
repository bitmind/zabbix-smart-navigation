/*
 * Usability pack: the pages and what the tweaks need to know about each one.
 *
 * Page (action) -> {
 *     list: selectors of the list, 8.0 (datatable) and 7.0 (table),
 *     columns: {native label: {label: new label, icon: 'host' | 'item' | 'info' | 'proxy' | 'template' | 'group',
 *         tint: light background, mono: monospaced, update: link "Update", duration: times such as "1h 2m 3s",
 *         encryption: "None" is off}},
 *     fields: fields of the filter that select the rows (not the ones that change the look of the list):
 *         {type, name or prefix, off: value when not set, label: new label of the field,
 *         text: for a checkbox, field with its value and unit},
 *     reset_all: "Reset all" in the empty list,
 *     problem_menu: changes of the context menu of the problems,
 *     hidden_problem_counts: numbers of symptoms and suppressed problems in the filter
 * }
 *
 * Every label goes in Module::STRINGS (translations).
 */
window.UsabilityPackPages = (function () {
	'use strict';

	// Fields of many filters.
	const GROUPS = {type: 'multiselect', prefix: 'groupids_'};
	const TRIGGERS = {type: 'multiselect', prefix: 'triggerids_'};
	const HOSTS = {type: 'multiselect', prefix: 'hostids_'};
	const TAGS = {type: 'tags'};
	const SEVERITIES = {type: 'checkboxes', prefix: 'severities['};

	return {
		// Monitoring > Latest data
		'latest.view': {
			list: ['#datatable-latest', 'form[name="items"] .list-table'],
			columns: {
				'Host': {icon: 'host'},
				'Name': {label: 'Item', icon: 'item', tint: true},
				'Last value': {tint: true, mono: true}
			},
			fields: [GROUPS, HOSTS,
				{type: 'text', name: 'name', label: 'Item name'},
				TAGS,
				{type: 'radio', name: 'state', off: '-1'}
			],
			// Without a filter this page shows nothing.
			reset_all: false
		},

		// Monitoring > Hosts
		'host.view': {
			list: ['#datatable-hosts', 'form[name="host_view"] .list-table'],
			columns: {
				'Name': {label: 'Host name', icon: 'host'}
			},
			fields: [
				{type: 'text', name: 'name', label: 'Host name'},
				GROUPS,
				{type: 'text', name: 'ip'},
				{type: 'text', name: 'dns'},
				{type: 'text', name: 'port'},
				SEVERITIES,
				{type: 'radio', name: 'status', off: '-1'},
				{...TAGS, label: 'Host tags'},
				{type: 'checkbox', name: 'maintenance_status', off: true}
			],
			reset_all: true
		},

		// Monitoring > Problems
		'problem.view': {
			list: ['#datatable-problems', '#flickerfreescreen_problem .list-table'],
			columns: {
				'Time': {label: 'Time/Details', icon: 'info'},
				'Host': {icon: 'host'},
				'Duration': {duration: true},
				'Update': {update: true}
			},
			fields: [GROUPS, HOSTS, TRIGGERS,
				{type: 'text', name: 'name'},
				SEVERITIES,
				{type: 'checkbox', name: 'age_state', off: false, text: ['age', 'days']},
				{type: 'inventory'},
				{...TAGS, label: 'Problem tags'},
				{type: 'radio', name: 'acknowledgement_status', off: '0'}
			],
			reset_all: true,
			problem_menu: true,
			hidden_problem_counts: true
		},

		// Data collection > Hosts
		'host.list': {
			list: ['#datatable-hosts', 'form[name="hosts"] .list-table'],
			columns: {
				'Name': {label: 'Host name', icon: 'host'},
				'Proxy': {icon: 'proxy'},
				'Templates': {icon: 'template'},
				'Agent encryption': {encryption: true}
			},
			fields: [
				{type: 'multiselect', prefix: 'filter_groups_'},
				{type: 'multiselect', prefix: 'filter_templates_'},
				{type: 'text', name: 'filter_host', label: 'Host name'},
				{type: 'text', name: 'filter_dns'},
				{type: 'text', name: 'filter_ip'},
				{type: 'text', name: 'filter_port'},
				{type: 'radio', name: 'filter_status', off: '-1'},
				{type: 'radio', name: 'filter_monitored_by', off: '-1'},
				{type: 'multiselect', prefix: 'filter_proxyids_'},
				{type: 'multiselect', prefix: 'filter_proxy_groupids_'},
				{...TAGS, label: 'Host tags'}
			],
			reset_all: true
		},

		// Data collection > Template groups
		'templategroup.list': {
			list: ['form[name="templategroup_list"] .list-table'],
			columns: {
				'Name': {label: 'Template group name', icon: 'group'}
			},
			fields: [{type: 'text', name: 'filter_name', label: 'Template group name'}],
			reset_all: true
		},

		// Data collection > Host groups
		'hostgroup.list': {
			list: ['form[name="hostgroup_list"] .list-table'],
			columns: {
				'Name': {label: 'Host group name', icon: 'group'}
			},
			fields: [{type: 'text', name: 'filter_name', label: 'Host group name'}],
			reset_all: true
		},

		// Data collection > Templates
		'template.list': {
			list: ['#datatable-templates', 'form[name="templates"] .list-table'],
			columns: {
				'Name': {label: 'Template name', icon: 'template'}
			},
			fields: [
				{type: 'multiselect', prefix: 'filter_groups_'},
				{type: 'multiselect', prefix: 'filter_templates_'},
				{type: 'text', name: 'filter_name', label: 'Template name'},
				{type: 'text', name: 'filter_vendor_name'},
				{type: 'text', name: 'filter_vendor_version'},
				TAGS
			],
			reset_all: true
		},

		// Data collection > Maintenance
		'maintenance.list': {
			list: ['form[name="maintenance_list"] .list-table'],
			columns: {
				'Name': {label: 'Maintenance period name'}
			},
			fields: [
				{type: 'multiselect', prefix: 'filter_groups_'},
				{type: 'text', name: 'filter_name', label: 'Maintenance period name'},
				{type: 'radio', name: 'filter_status', off: '-1'}
			],
			reset_all: true
		},

		// Data collection > Discovery
		'discovery.list': {
			list: ['form[name="druleForm"] .list-table'],
			columns: {
				'Name': {label: 'Discovery rule name'}
			},
			fields: [
				{type: 'text', name: 'filter_name', label: 'Discovery rule name'},
				{type: 'radio', name: 'filter_status', off: '-1'}
			],
			reset_all: true
		}
	};
})();
