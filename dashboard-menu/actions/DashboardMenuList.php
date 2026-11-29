<?php declare(strict_types = 0);

namespace Modules\DashboardMenu\Actions;

use API;
use CController;
use CControllerResponseData;
use CCsrfTokenHelper;
use CMenuPopupHelper;
use CRoleHelper;
use CWebUser;
use ReflectionMethod;

/**
 * Data for the All dashboards list (assets/js/dashboard-menu.js), as JSON:
 *
 * {
 *   "dashboards": {
 *     "<dashboardid>": {
 *       "owner": "<name>", "editable": true, "public": false,
 *       "users": [{"name": "<name>", "read_write": true}, ...], "user_groups": [...],
 *       "menu": {"type": "dashboard", "data": {...}} | null,
 *       "properties": {"userid": "1", "name": "..", "display_period": "30", "auto_start": "1"}
 *     }, ...
 *   },
 *   "update": {"action": "dashboardmenu.update", "token_name": "_csrf_token", "token": "..."} | null,
 *   "calendar": true
 * }
 *
 * Names come from user.get / usergroup.get, as in the native properties and sharing dialogues: the ones the current
 * user cannot see are "Inaccessible user" / "Inaccessible user group". "menu" is the popup menu of the dashboard page.
 */
class DashboardMenuList extends CController {

	// Public: matches CController::init() in Zabbix 7.0 (a protected override can be a fatal error there).
	public function init(): void {
		// Read-only endpoint (POST only because of the number of ids).
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput([
			'dashboardids' => 'required|array_db dashboard.dashboardid'
		]);

		if (!$ret) {
			$this->respond(['error' => _('Incorrect request.')]);
		}

		return $ret;
	}

	protected function checkPermissions(): bool {
		return $this->checkAccess(CRoleHelper::UI_MONITORING_DASHBOARD);
	}

	protected function doAction(): void {
		$can_edit = CWebUser::checkAccess(CRoleHelper::ACTIONS_EDIT_DASHBOARDS);
		$can_view_reports = $this->checkAccess(CRoleHelper::UI_REPORTS_SCHEDULED_REPORTS);
		$can_create_reports = $this->checkAccess(CRoleHelper::ACTIONS_MANAGE_SCHEDULED_REPORTS);

		$dashboards = API::Dashboard()->get([
			'output' => ['dashboardid', 'name', 'userid', 'private', 'display_period', 'auto_start'],
			'selectUsers' => ['userid', 'permission'],
			'selectUserGroups' => ['usrgrpid', 'permission'],
			'dashboardids' => $this->getInput('dashboardids'),
			'preservekeys' => true
		]) ?: [];

		$editable = API::Dashboard()->get([
			'output' => ['dashboardid'],
			'dashboardids' => array_keys($dashboards),
			'editable' => true,
			'preservekeys' => true
		]) ?: [];

		$userids = [];
		$usrgrpids = [];

		foreach ($dashboards as $dashboard) {
			$userids[$dashboard['userid']] = true;
			$userids += array_fill_keys(array_column($dashboard['users'], 'userid'), true);
			$usrgrpids += array_fill_keys(array_column($dashboard['userGroups'], 'usrgrpid'), true);
		}

		$user_names = array_map('getUserFullname', API::User()->get([
			'output' => ['username', 'name', 'surname'],
			'userids' => array_keys($userids),
			'preservekeys' => true
		]) ?: []);

		$group_names = array_column(API::UserGroup()->get([
			'output' => ['usrgrpid', 'name'],
			'usrgrpids' => array_keys($usrgrpids)
		]) ?: [], 'name', 'usrgrpid');

		$reports = $can_view_reports
			? array_column(API::Report()->get([
				'output' => ['dashboardid'],
				'filter' => ['dashboardid' => array_keys($dashboards)]
			]) ?: [], 'dashboardid', 'dashboardid')
			: [];

		$result = [];

		foreach ($dashboards as $dashboardid => $dashboard) {
			$is_editable = array_key_exists($dashboardid, $editable);

			$result[$dashboardid] = [
				'owner' => $user_names[$dashboard['userid']] ?? _('Inaccessible user'),
				'editable' => $is_editable,
				'public' => $dashboard['private'] == PUBLIC_SHARING,
				'users' => self::shares($dashboard['users'], 'userid', $user_names, _('Inaccessible user')),
				'user_groups' => self::shares($dashboard['userGroups'], 'usrgrpid', $group_names,
					_('Inaccessible user group')
				),
				'menu' => self::popupMenu([
					'dashboardid' => (string) $dashboardid,
					'editable' => $is_editable,
					'has_related_reports' => array_key_exists($dashboardid, $reports),
					'can_edit_dashboards' => $can_edit,
					'can_view_reports' => $can_view_reports,
					'can_create_reports' => $can_create_reports
				]),
				'properties' => array_intersect_key($dashboard,
					array_flip(['userid', 'name', 'display_period', 'auto_start'])
				)
			];
		}

		$this->respond([
			'dashboards' => (object) $result,
			'update' => $can_edit
				? [
					'action' => 'dashboardmenu.update',
					'token_name' => CSRF_TOKEN_NAME,
					'token' => CCsrfTokenHelper::get('dashboardmenu.update')
				]
				: null,
			'calendar' => $can_view_reports && $can_create_reports
		]);
	}

	// [['name' => .., 'read_write' => ..], ...] sorted by name.
	private static function shares(array $shares, string $id_field, array $names, string $inaccessible): array {
		$result = [];

		foreach ($shares as $share) {
			$result[] = [
				'name' => $names[$share[$id_field]] ?? $inaccessible,
				'read_write' => $share['permission'] == PERM_READ_WRITE
			];
		}

		usort($result, static fn(array $a, array $b): int => strnatcasecmp($a['name'], $b['name']));

		return $result;
	}

	/**
	 * Native popup menu data. Arguments are passed by parameter name, so that a different signature in another version
	 * gives no menu instead of a wrong one.
	 */
	private static function popupMenu(array $values): ?array {
		if (!method_exists(CMenuPopupHelper::class, 'getDashboard')) {
			return null;
		}

		$args = [];

		foreach ((new ReflectionMethod(CMenuPopupHelper::class, 'getDashboard'))->getParameters() as $parameter) {
			if (array_key_exists($parameter->getName(), $values)) {
				$args[] = $values[$parameter->getName()];
			}
			elseif ($parameter->isOptional()) {
				break;
			}
			else {
				return null;
			}
		}

		return CMenuPopupHelper::getDashboard(...$args);
	}

	private function respond(array $data): void {
		$this->setResponse(new CControllerResponseData(['main_block' => json_encode($data)]));
	}
}
