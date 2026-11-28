<?php
// Dashboard menu: grouping and order of the dashboards. Run: php tests/php/dashboard_menu_test.php
namespace Zabbix\Core {
	class CModule {}
}

namespace {
	require __DIR__.'/stubs.php';
	require __DIR__.'/../../dashboard-menu/Module.php';

	$class = new ReflectionClass('Modules\DashboardMenu\Module');
	$split = $class->getMethod('splitName');
	$group = $class->getMethod('groupDashboards');
	$short = $class->getMethod('shortLabel');

	check('short label kept', $short->invoke(null, 'Applications'), 'Applications');
	check('15 characters kept', $short->invoke(null, '123456789012345'), '123456789012345');
	check('longer label cut at 15 + ellipsis', $short->invoke(null, 'ApplicationsApplications'),
		"ApplicationsApp\u{2026}"
	);
	check('multibyte counted as characters', $short->invoke(null, str_repeat("\u{00e8}", 16)),
		str_repeat("\u{00e8}", 15)."\u{2026}"
	);
	check('no space before the ellipsis', $short->invoke(null, 'Network devices and more'), "Network devices\u{2026}");

	check('no slash', $split->invoke(null, 'Global view'), ['Global view']);
	check('menu / name, trimmed', $split->invoke(null, ' Network / Core '), ['Network', 'Core']);
	check('menu / submenu / name', $split->invoke(null, 'Sites/Rome/DC1'), ['Sites', 'Rome', 'DC1']);
	check('rest after the second slash stays in the name', $split->invoke(null, 'A/B/C/D'), ['A', 'B', 'C/D']);
	check('// is a literal slash', $split->invoke(null, 'TCP//IP/Overview'), ['TCP/IP', 'Overview']);
	check('only // = no menu, shown unescaped', $split->invoke(null, 'In//Out'), ['In/Out']);
	check('/// = literal slash + separator', $split->invoke(null, 'A///B'), ['A/', 'B']);
	check('leading slash = no menu, full name', $split->invoke(null, '/Leading'), ['/Leading']);
	check('trailing slash = no menu, full name', $split->invoke(null, 'Trailing/'), ['Trailing/']);
	check('empty submenu = no menu, full name', $split->invoke(null, 'A/ /B'), ['A/ /B']);

	$dashboards = [];

	foreach (['Network/Core', 'servers/Web 10', 'Global view', 'Servers/Web 2', 'Network/Access', 'Zabbix server',
			'/Leading slash', 'Servers/DB/Primary', 'alpha', ' Network / Edge ', 'Servers/DB/Backup', 'Servers/App/X',
			'TCP//IP/Overview'] as $i => $name) {
		$dashboards[] = ['dashboardid' => (string) ($i + 1), 'name' => $name];
	}

	$result = $group->invoke(null, $dashboards);
	$names = static fn(array $list): array => array_column($list, 'name');

	check('menus in natural case-insensitive order', array_keys($result['menus']),
		['Network', 'servers', 'Servers', 'TCP/IP']
	);
	check('Network: names without prefix, sorted, trimmed', $names($result['menus']['Network']['items']),
		['Access', 'Core', 'Edge']
	);
	check('Servers: submenus sorted', array_keys($result['menus']['Servers']['submenus']), ['App', 'DB']);
	check('Servers/DB: dashboards sorted', $names($result['menus']['Servers']['submenus']['DB']), ['Backup', 'Primary']);
	check('Servers: direct dashboards', $names($result['menus']['Servers']['items']), ['Web 2']);
	check('full name and id kept', $result['menus']['Servers']['submenus']['DB'][0],
		['dashboardid' => '11', 'name' => 'Backup', 'full_name' => 'Servers/DB/Backup']
	);
	check('other: no menu, full name, sorted', $names($result['other']),
		['/Leading slash', 'alpha', 'Global view', 'Zabbix server']
	);
	check('no dashboards', $group->invoke(null, []), ['menus' => [], 'other' => []]);

	done();
}
