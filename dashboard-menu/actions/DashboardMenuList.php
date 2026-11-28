<?php declare(strict_types = 0);

namespace Modules\DashboardMenu\Actions;

use API;
use CController;
use CControllerResponseData;
use CCsrfTokenHelper;
use CRoleHelper;
use CWebUser;

/**
 * Data for the All dashboards list (assets/js/dashboard-menu.js), as JSON:
 *
 * {
 *   "owners": {"<dashboardid>": "<owner name>", ...},
 *   "rename": {"action": "dashboardmenu.rename", "token_name": "_csrf_token", "token": "..."} | null
 * }
 *
 * Owner names as in the dashboard properties (CDashboardHelper::getOwnerName()): user.get, so a user the current
 * user cannot see is "Inaccessible user". "rename" is null without the "Create and edit dashboards" action.
 */
class DashboardMenuList extends CController {

	// Public: matches CController::init() in Zabbix 7.0 (a protected override can be a fatal error there).
	public function init(): void {
		// Read-only GET endpoint.
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput([
			'dashboardids' => 'array_db dashboard.dashboardid'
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
		$dashboardids = $this->getInput('dashboardids', []);
		$owners = [];

		if ($dashboardids) {
			$dashboards = API::Dashboard()->get([
				'output' => ['dashboardid', 'userid'],
				'dashboardids' => $dashboardids
			]) ?: [];

			$users = API::User()->get([
				'output' => ['username', 'name', 'surname'],
				'userids' => array_values(array_unique(array_column($dashboards, 'userid'))),
				'preservekeys' => true
			]) ?: [];

			foreach ($dashboards as $dashboard) {
				$owners[$dashboard['dashboardid']] = array_key_exists($dashboard['userid'], $users)
					? getUserFullname($users[$dashboard['userid']])
					: _('Inaccessible user');
			}
		}

		$this->respond([
			'owners' => (object) $owners,
			'rename' => CWebUser::checkAccess(CRoleHelper::ACTIONS_EDIT_DASHBOARDS)
				? [
					'action' => 'dashboardmenu.rename',
					'token_name' => CSRF_TOKEN_NAME,
					'token' => CCsrfTokenHelper::get('dashboardmenu.rename')
				]
				: null
		]);
	}

	private function respond(array $data): void {
		$this->setResponse(new CControllerResponseData(['main_block' => json_encode($data)]));
	}
}
