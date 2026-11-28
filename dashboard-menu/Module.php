<?php declare(strict_types = 0);

namespace Modules\DashboardMenu;

use API;
use APP;
use CLegacyAction;
use CMenu;
use CMenuItem;
use CProfile;
use CRouter;
use CUrl;
use CViewHelper;
use CWebUser;
use Throwable;
use Zabbix\Core\CModule;

/**
 * Dashboard menu: the main menu item "Dashboards" becomes a submenu.
 *
 * Dashboard names are split at "/" (at most three parts, "//" is a literal slash):
 * - "Menu/Name"          -> Menu > Name;
 * - "Menu/Submenu/Name"  -> Menu > Submenu > Name (the rest after the second "/" stays in the name);
 * - names without "/" (or with an empty part) go to the "•" menu, with their full name.
 * Items, in this order: All dashboards (dashboard.list), the menus, "•". Inside a menu: submenus, then dashboards.
 * When no dashboard has a menu, the first DIRECT_ITEMS dashboards are on the first level and the others under "•".
 *
 * Dashboards come from dashboard.get (the API returns only the dashboards the user can read); menus and dashboards
 * are sorted like the list (natural, case-insensitive, by name).
 *
 * Dashboard items carry data-dashboardid / data-name: assets/js/dashboard-menu.js reads them (menu order) for the
 * previous / next buttons of the dashboard page.
 */
class Module extends CModule {

	// Label of the menu with the dashboards that have no menu (bullet).
	public const OTHER_LABEL = "\u{2022}";

	// Dashboards on the first level when no dashboard has a menu.
	public const DIRECT_ITEMS = 5;

	/*
	 * Labels of the first level (inside the sidebar) longer than this are cut: a long label widens the whole sidebar.
	 * The levels below are popups, cut by CSS (assets/css/dashboard-menu.css).
	 */
	public const FIRST_LEVEL_LENGTH = 15;

	// Legacy pages that never render the menu (images, maps).
	private const NO_MENU_PAGES = ['chart.php', 'chart2.php', 'chart3.php', 'chart4.php', 'chart6.php', 'chart7.php',
		'image.php', 'imgstore.php', 'map.php'
	];

	/**
	 * No parameter type: the base method takes CAction (7.0, later 8.0) or CController (8.0.0), and an untyped
	 * parameter is compatible with both (a typed one is a fatal error when it differs).
	 *
	 * @param CAction|CController $action
	 */
	public function onBeforeAction($action): void {
		try {
			if ($this->rendersMenu($action)) {
				$this->buildMenu($action->getAction());
			}
		}
		catch (Throwable $e) {
			// Never break a page because of the menu: the native "Dashboards" item stays.
			error_log('[dashboard-menu] '.$e->getMessage());
		}
	}

	private function rendersMenu($action): bool {
		if (!CWebUser::isLoggedIn() || !APP::Component()->has('menu.main')
				|| CViewHelper::loadLayoutMode() == ZBX_LAYOUT_KIOSKMODE) {
			return false;
		}

		if ($action instanceof CLegacyAction) {
			return !in_array($action->getAction(), self::NO_MENU_PAGES, true);
		}

		return self::router()->getLayout() === 'layout.htmlpage';
	}

	// 7.0 registers the router as a component; 8.0 has a CRouter singleton.
	private static function router(): CRouter {
		return APP::Component()->has('router') ? APP::Component()->get('router') : CRouter::getInstance();
	}

	private function buildMenu(string $action_name): void {
		$item = self::findDashboardItem(APP::Component()->get('menu.main'));

		if ($item === null) {
			return;
		}

		// No "limit": 8.0 dashboard.get rejects it (the call returns false and adds an error message).
		$dashboards = API::Dashboard()->get([
			'output' => ['dashboardid', 'name']
		]);

		$tree = self::groupDashboards($dashboards ?: []);

		$submenu = new CMenu([
			(new CMenuItem(_('All dashboards')))
				->setUrl((new CUrl('zabbix.php'))->setArgument('action', 'dashboard.list'), 'dashboard.list')
		]);

		foreach ($tree['menus'] as $name => $menu) {
			$submenu->add(self::folderItem((string) $name, self::menuContent($menu), true));
		}

		$other = $tree['other'];

		// No menus at all: the first dashboards directly on the first level.
		if (!$tree['menus']) {
			foreach (array_splice($other, 0, self::DIRECT_ITEMS) as $dashboard) {
				$submenu->add(self::dashboardItem($dashboard, true));
			}
		}

		if ($other) {
			$submenu->add(self::folderItem(self::OTHER_LABEL, self::menuContent(['submenus' => [], 'items' => $other])));
		}

		$item->setSubMenu($submenu);

		/*
		 * The native selection already ran on the old item. Select the current dashboard (dashboard.view without
		 * dashboardid shows the one in the profile). Only "Dashboards" is opened, as the native menu does: the menus
		 * of the third level are fixed popups placed by the sidebar JS when they open, an open one at page load stays
		 * at the top of the window.
		 */
		$params = $_REQUEST;

		if ($action_name === 'dashboard.view' && !array_key_exists('dashboardid', $params)) {
			$dashboardid = CProfile::get('web.dashboard.dashboardid');

			if ($dashboardid !== null) {
				$params['dashboardid'] = (string) $dashboardid;
			}
		}

		if ($submenu->setSelectedByAction($action_name, $params)) {
			if (!$item->isSelected()) {
				$item->setSelected();
			}

			if (CViewHelper::loadSidebarMode() != ZBX_SIDEBAR_VIEW_MODE_COMPACT) {
				$item->addClass('is-expanded');
			}
		}
	}

	// Top-level item of dashboard.view (looked up by action: the label is translated).
	private static function findDashboardItem(CMenu $menu): ?CMenuItem {
		foreach ($menu->getMenuItems() as $item) {
			if ($item->getAction() === 'dashboard.view') {
				return $item;
			}
		}

		return null;
	}

	/**
	 * Splits a dashboard name into menu parts and name ("//" = literal "/").
	 *
	 * @return array  [<menu>, (<submenu>,) <name>] trimmed, or [<full name>] when there is no menu.
	 */
	private static function splitName(string $name): array {
		$escaped = str_replace('//', "\0", $name);
		$parts = explode('/', $escaped, 3);

		if (count($parts) == 1) {
			return [str_replace("\0", '/', $escaped)];
		}

		foreach ($parts as &$part) {
			$part = trim(str_replace("\0", '/', $part));

			// "/Name", "Menu/", "Menu//": not a menu, shown with the name as it is.
			if ($part === '') {
				return [$name];
			}
		}
		unset($part);

		return $parts;
	}

	/**
	 * @param array $dashboards  [['dashboardid' => .., 'name' => ..], ...]
	 *
	 * @return array  [
	 *                  'menus' => [<menu> => ['submenus' => [<submenu> => [<item>, ...]], 'items' => [<item>, ...]]],
	 *                  'other' => [<item>, ...]
	 *                ]
	 *                <item> = ['dashboardid', 'name' (shown), 'full_name']. Natural case-insensitive order everywhere.
	 */
	private static function groupDashboards(array $dashboards): array {
		$menus = [];
		$other = [];

		foreach ($dashboards as $dashboard) {
			$parts = self::splitName($dashboard['name']);
			$item = [
				'dashboardid' => $dashboard['dashboardid'],
				'name' => end($parts),
				'full_name' => $dashboard['name']
			];

			if (count($parts) == 1) {
				$other[] = $item;
			}
			else {
				$menus[$parts[0]] ??= ['submenus' => [], 'items' => []];

				if (count($parts) == 3) {
					$menus[$parts[0]]['submenus'][$parts[1]][] = $item;
				}
				else {
					$menus[$parts[0]]['items'][] = $item;
				}
			}
		}

		$by_name = static fn(array $a, array $b): int => strnatcasecmp($a['name'], $b['name']);

		uksort($menus, 'strnatcasecmp');

		foreach ($menus as &$menu) {
			uksort($menu['submenus'], 'strnatcasecmp');

			foreach ($menu['submenus'] as &$items) {
				usort($items, $by_name);
			}
			unset($items);

			usort($menu['items'], $by_name);
		}
		unset($menu);

		usort($other, $by_name);

		return ['menus' => $menus, 'other' => $other];
	}

	// Content of a menu: its submenus first, then its dashboards.
	private static function menuContent(array $menu): CMenu {
		$content = new CMenu();

		foreach ($menu['submenus'] as $name => $items) {
			$content->add(self::folderItem((string) $name, self::menuContent(['submenus' => [], 'items' => $items])));
		}

		foreach ($menu['items'] as $dashboard) {
			$content->add(self::dashboardItem($dashboard));
		}

		return $content;
	}

	// First level: at most FIRST_LEVEL_LENGTH characters, then an ellipsis (the full label is in the tooltip).
	private static function shortLabel(string $label): string {
		return mb_strlen($label) > self::FIRST_LEVEL_LENGTH
			? rtrim(mb_substr($label, 0, self::FIRST_LEVEL_LENGTH))."\u{2026}"
			: $label;
	}

	private static function folderItem(string $label, CMenu $content, bool $first_level = false): CMenuItem {
		return (new CMenuItem($first_level ? self::shortLabel($label) : $label))
			->setTitle($label)
			->setSubMenu($content);
	}

	private static function dashboardItem(array $dashboard, bool $first_level = false): CMenuItem {
		return (new CMenuItem($first_level ? self::shortLabel($dashboard['name']) : $dashboard['name']))
			->setTitle($dashboard['name'])
			->setAttribute('data-dashboardid', $dashboard['dashboardid'])
			->setAttribute('data-name', $dashboard['full_name'])
			->setUrl(
				(new CUrl('zabbix.php'))
					->setArgument('action', 'dashboard.view')
					->setArgument('dashboardid', $dashboard['dashboardid']),
				'dashboard.view?dashboardid='.$dashboard['dashboardid']
			);
	}
}
