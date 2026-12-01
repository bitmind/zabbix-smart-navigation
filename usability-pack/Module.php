<?php declare(strict_types = 0);

namespace Modules\UsabilityPack;

use Zabbix\Core\CModule;

/**
 * Usability pack: independent tweaks of the frontend, each one enabled or disabled by its id in config.json.
 *
 * Only the assets of the enabled tweaks are loaded: a disabled tweak leaves no trace in the page.
 */
class Module extends CModule {

	/**
	 * Tweaks, in the order of the README:
	 *   '<id>' => ['default' => bool (option missing in config.json), 'js' => [files], 'css' => [files]]
	 *
	 * The id (lowercase, digits, underscores) is the option of config.json and never changes. Files are in assets/js and
	 * assets/css, named after the id.
	 */
	public const TWEAKS = [
		'improved_field_names' => ['default' => true, 'js' => ['improved_field_names.js']],
		'improved_readability' => ['default' => true, 'js' => ['improved_readability.js'],
			'css' => ['improved_readability.css']
		],
		'menu_icons' => ['default' => true, 'js' => ['menu_icons.js'], 'css' => ['menu_icons.css']],
		'active_filters' => ['default' => true, 'js' => ['active_filters.js'], 'css' => ['active_filters.css']],
		'severity_colors' => ['default' => true, 'js' => ['severity_colors.js'],
			'css' => ['severity_colors.css']
		],
		'short_duration' => ['default' => true, 'js' => ['short_duration.js']],
		'problem_menu' => ['default' => true, 'js' => ['problem_menu.js']],
		'update_on_hover' => ['default' => true, 'js' => ['update_on_hover.js'], 'css' => ['update_on_hover.css']],
		'hidden_problem_counts' => ['default' => true, 'js' => ['hidden_problem_counts.js'],
			'css' => ['hidden_problem_counts.css']
		],
		'encryption_none' => ['default' => true, 'js' => ['encryption_none.js']],
		'form_status' => ['default' => true, 'js' => ['form_status.js'], 'css' => ['form_status.css']],
		'page_context' => ['default' => true, 'js' => ['page_context.js'], 'css' => ['page_context.css']],
		'saved_filter_buttons' => ['default' => true, 'js' => ['saved_filter_buttons.js'],
			'css' => ['saved_filter_buttons.css']
		],
		'links_on_hover' => ['default' => true, 'js' => ['links_on_hover.js'], 'css' => ['links_on_hover.css']],
		'form_menu' => ['default' => true, 'js' => ['form_menu.js'], 'css' => ['form_menu.css']],
		'form_audit_log' => ['default' => true, 'js' => ['form_audit_log.js'], 'css' => ['form_audit_log.css']],
		'host_menu_reports' => ['default' => true, 'js' => ['host_menu_reports.js']],
		'user_action_log' => ['default' => true, 'js' => ['user_action_log.js']],
		'sort_last_value' => ['default' => true, 'js' => ['sort_last_value.js'], 'css' => ['sort_last_value.css']]
	];

	// Pages and helpers, loaded before the tweaks.
	private const COMMON_JS = ['pages.js', 'usability-pack.js'];
	private const COMMON_CSS = ['usability-pack.css'];

	// Native labels used by the tweaks (UsabilityPack.text()), translated by the catalog of the frontend if they are there.
	private const STRINGS = ['Action', 'Action log', 'Action name', 'Actions', 'Add', 'Agent encryption', 'API token',
		'API token name', 'Audit log', 'Availability', 'Configuration', 'Dashboard', 'Dashboard name', 'Dashboards',
		'Device', 'Device name', 'Discovery', 'Discovery rule', 'Discovery rule name', 'Duration', 'Execute items now',
		'Graphs', 'History', 'History/Graphs', 'Host', 'Host group', 'Host group name', 'Host name', 'Host tags',
		'Hosts', 'Item', 'Item name', 'Items', 'Last day', 'Last month', 'Last value', 'Last week', 'Last year',
		'Latest data', 'Links', 'Maintenance', 'Maintenance period', 'Maintenance period name', 'Map', 'Map name',
		'Media type', 'Media type name', 'Name', 'None', 'Problem', 'Problem tags', 'Problems', 'Proxy', 'Proxy group',
		'Proxy group name', 'Proxy name', 'Report', 'Report name', 'Reports', 'Save filter as', 'Script', 'Script name',
		'Scripts', 'Service', 'Service name', 'Show audit log for', 'Show logs', 'SLA', 'SLA name', 'Template',
		'Template group', 'Template group name', 'Template name', 'Templates', 'Time', 'Time/Details', 'Top triggers',
		'Triggers', 'Unexpected server error.', 'Update', 'Update problem', 'Update saved filter', 'User group',
		'User group name', 'User role', 'User role name', 'View', 'Web'
	];

	// Called by the page layouts of 7.0 and 8.0. The manifest has no assets.
	public function getAssets(): array {
		return self::tweakAssets(self::TWEAKS, self::readConfig(self::TWEAKS, __DIR__.'/config.json'));
	}

	public function getTranslationStrings(): array {
		return [self::COMMON_JS[0] => array_combine(self::STRINGS, array_map('_', self::STRINGS))];
	}

	private static function tweakAssets(array $tweaks, array $config): array {
		$assets = ['css' => [], 'js' => []];

		foreach ($tweaks as $id => $tweak) {
			if ($config[$id]) {
				foreach (array_keys($assets) as $type) {
					$assets[$type] = array_merge($assets[$type], $tweak[$type] ?? []);
				}
			}
		}

		if ($assets['js']) {
			$assets['js'] = array_merge(self::COMMON_JS, $assets['js']);
			$assets['css'] = array_merge(self::COMMON_CSS, $assets['css']);
		}

		return $assets;
	}

	/**
	 * config.json (JSON with // comments on their own line) over the defaults: unknown ids and wrong types are ignored.
	 *
	 * @return array  id => enabled
	 */
	private static function readConfig(array $tweaks, string $file): array {
		$config = array_map(static fn(array $tweak): bool => $tweak['default'], $tweaks);

		if (!is_readable($file)) {
			return $config;
		}

		$data = json_decode(preg_replace('#^\s*//.*$#m', '', (string) file_get_contents($file)), true);

		if (!is_array($data)) {
			error_log('[usability-pack] config.json is not valid, defaults used');

			return $config;
		}

		return array_replace($config, array_intersect_key(array_filter($data, 'is_bool'), $config));
	}
}
