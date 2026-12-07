/*
 * Usability pack: the pages and what the tweaks need to know about each one.
 *
 * Page (action, or PHP file of the pages without one) -> {
 *     list: selectors of the list, 8.0 (datatable) and 7.0 (table),
 *     columns: {native label: {label: new label, icon: 'host' | 'item' | 'info' | 'proxy' | 'template' | 'problem' | 'host-group' |
 *         'template-group' (icon of the header), row_icon: the same, before each link of the column,
 *         tint: light background, mono: monospaced, update: link "Update", duration: times such as "1h 2m 3s",
 *         encryption: "None" is off, links: link with a count, shown on the row under the mouse,
 *         sort: by last value}},
 *     title_icon: icon of the title of the page,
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

	function radio(name, off) {
		return {type: 'radio', name, off};
	}

	// Page with a table (in one of the forms) and the classic filter, "Name" in both: "Map name" in the filter, "Map" in the list.
	function nameList(forms, object, {icon = null, title_icon = null, fields = []} = {}) {
		return {
			list: forms.split(', ').map((form) => 'form[name="' + form + '"] .list-table'),
			columns: {'Name': {label: object, icon}},
			title_icon,
			fields: [{type: 'text', name: 'filter_name', label: object + ' name'}, ...fields],
			reset_all: true
		};
	}

	return {
		// Monitoring > Latest data
		'latest.view': {
			list: ['#datatable-latest', 'form[name="items"] .list-table'],
			columns: {
				'Host': {icon: 'host'},
				'Name': {label: 'Item', icon: 'item', tint: true},
				'Last value': {tint: true, mono: true, sort: true}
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
				'Name': {label: 'Host', icon: 'host', row_icon: 'host'},
				'Latest data': {links: true},
				'Problems': {links: true},
				'Graphs': {links: true},
				'Dashboards': {links: true},
				'Web': {links: true}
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

		// Monitoring > Problems > Event details
		'tr_events.php': {list: [], columns: {}, fields: [], title_icon: 'problem'},

		// Monitoring > Problems
		'problem.view': {
			list: ['#datatable-problems', '#flickerfreescreen_problem .list-table'],
			columns: {
				'Time': {label: 'Time/Details', icon: 'info'},
				'Host': {icon: 'host'},
				'Problem': {icon: 'problem'},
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
				'Name': {label: 'Host', icon: 'host'},
				'Items': {links: true},
				'Triggers': {links: true},
				'Graphs': {links: true},
				'Discovery': {links: true},
				'Web': {links: true},
				'Proxy': {icon: 'proxy'},
				'Templates': {icon: 'template'},
				'Agent encryption': {encryption: true}
			},
			title_icon: 'host',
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

		// Dashboards > All dashboards
		'dashboard.list': nameList('dashboardForm', 'Dashboard', {fields: [radio('filter_show', '0')]}),

		// Monitoring > Maps
		'sysmaps.php': nameList('frm_maps', 'Map'),

		// Services > Services (view, edit)
		'service.list': nameList('service_list', 'Service', {fields: [radio('filter_status', '-1'), TAGS]}),
		'service.list.edit': nameList('service_list', 'Service', {
			fields: [radio('filter_status', '-1'),
				{type: 'checkbox', name: 'filter_without_children', off: false},
				{type: 'checkbox', name: 'filter_without_problem_tags', off: false},
				TAGS
			]
		}),

		// Services > SLA
		'sla.list': nameList('sla_list', 'SLA', {fields: [radio('filter_status', '-1'), TAGS]}),

		// Reports > Scheduled reports (form of 7.0, of 8.0)
		'scheduledreport.list': nameList('scheduledreport-form, scheduledreport-list-form', 'Report', {
			fields: [radio('filter_show', '0'), radio('filter_status', '-1')]
		}),

		// Data collection > Template groups, Host groups
		'templategroup.list': nameList('templategroup_list', 'Template group', {
			icon: 'template-group', title_icon: 'template-group'
		}),
		'hostgroup.list': nameList('hostgroup_list', 'Host group', {icon: 'host-group', title_icon: 'host-group'}),

		// Data collection > Templates
		'template.list': {
			list: ['#datatable-templates', 'form[name="templates"] .list-table'],
			columns: {
				'Name': {label: 'Template', icon: 'template'},
				'Hosts': {links: true},
				'Items': {links: true},
				'Triggers': {links: true},
				'Graphs': {links: true},
				'Dashboards': {links: true},
				'Discovery': {links: true},
				'Web': {links: true}
			},
			title_icon: 'template',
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
		'maintenance.list': nameList('maintenance_list', 'Maintenance period', {
			fields: [{type: 'multiselect', prefix: 'filter_groups_'}, radio('filter_status', '-1')]
		}),

		// Data collection > Discovery
		'discovery.list': nameList('druleForm', 'Discovery rule', {fields: [radio('filter_status', '-1')]}),

		// Alerts > Actions (all the event sources), Media types, Scripts
		'action.list': nameList('action_list', 'Action', {fields: [radio('filter_status', '-1')]}),
		'mediatype.list': nameList('media-types-form', 'Media type', {fields: [radio('filter_status', '-1')]}),
		'script.list': nameList('scriptsForm', 'Script', {fields: [radio('filter_scope', '-1')]}),

		// Users > User groups, User roles, API tokens, Devices (8.0, no name in the filter)
		'usergroup.list': nameList('usergroups_form', 'User group', {fields: [radio('filter_user_status', '-1')]}),
		'userrole.list': nameList('userroles_form', 'User role'),
		'token.list': nameList('token_form', 'API token', {
			fields: [
				{type: 'multiselect', prefix: 'filter_userids_'},
				{type: 'checkbox', name: 'filter_expires_state', off: false, text: ['filter_expires_days', 'days']},
				{type: 'multiselect', prefix: 'filter_creator_userids_'},
				radio('filter_status', '-1')
			]
		}),
		'user.device.list': nameList('devices', 'Device', {
			fields: [
				{type: 'multiselect', prefix: 'filter_userids_'},
				{type: 'multiselect', prefix: 'filter_roleids_'},
				{type: 'multiselect', prefix: 'filter_usrgrpids_'},
				radio('filter_status', '-1')
			]
		}),

		// Administration > Proxy groups, Proxies
		'proxygroup.list': nameList('proxy_group_list', 'Proxy group', {fields: [radio('filter_state', '-1')]}),
		'proxy.list': nameList('proxy_list', 'Proxy', {
			fields: [radio('filter_operating_mode', '-1'), radio('filter_version', '-1')]
		})
	};
})();
