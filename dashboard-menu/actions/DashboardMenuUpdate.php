<?php declare(strict_types = 0);

namespace Modules\DashboardMenu\Actions;

use API;
use CController;
use CControllerResponseData;
use CRoleHelper;

/**
 * Updates the name (inline rename) or the properties (properties dialogue) of a dashboard of the All dashboards list.
 * POST with the CSRF token of this action.
 *
 * Response: {"success": true} or {"error": ["<message>", ...]}. dashboard.update checks the write permission and the
 * name (not empty, unique).
 */
class DashboardMenuUpdate extends CController {

	public function init(): void {
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput([
			'dashboardid' => 'required|db dashboard.dashboardid',
			'name' => 'required|not_empty|db dashboard.name',
			'userid' => 'db users.userid',
			'display_period' => 'db dashboard.display_period|in '.implode(',', DASHBOARD_DISPLAY_PERIODS),
			'auto_start' => 'db dashboard.auto_start|in 0,1'
		]);

		if (!$ret) {
			$this->respond(['error' => self::messages() ?: [_('Incorrect request.')]]);
		}

		return $ret;
	}

	protected function checkPermissions(): bool {
		return $this->checkAccess(CRoleHelper::UI_MONITORING_DASHBOARD)
			&& $this->checkAccess(CRoleHelper::ACTIONS_EDIT_DASHBOARDS);
	}

	protected function doAction(): void {
		$dashboard = [
			'dashboardid' => $this->getInput('dashboardid'),
			'name' => $this->getInput('name')
		];

		$this->getInputs($dashboard, ['display_period', 'auto_start']);

		if ($this->hasInput('userid')) {
			// Only Super admins can set the owner: sent only when it changes.
			$db_dashboards = API::Dashboard()->get([
				'output' => ['userid'],
				'dashboardids' => $dashboard['dashboardid']
			]);

			if ($db_dashboards && bccomp($db_dashboards[0]['userid'], $this->getInput('userid')) != 0) {
				$dashboard['userid'] = $this->getInput('userid');
			}
		}

		$result = API::Dashboard()->update($dashboard);

		$this->respond($result ? ['success' => true] : ['error' => self::messages() ?: [_('Cannot update dashboard')]]);
	}

	private static function messages(): array {
		return function_exists('get_and_clear_messages') ? array_column(get_and_clear_messages(), 'message') : [];
	}

	private function respond(array $data): void {
		$this->setResponse(new CControllerResponseData(['main_block' => json_encode($data)]));
	}
}
