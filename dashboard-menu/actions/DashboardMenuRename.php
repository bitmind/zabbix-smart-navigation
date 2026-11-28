<?php declare(strict_types = 0);

namespace Modules\DashboardMenu\Actions;

use API;
use CController;
use CControllerResponseData;
use CRoleHelper;

/**
 * Renames a dashboard (inline rename of the All dashboards list). POST with the CSRF token of this action.
 *
 * Response: {"success": true} or {"error": ["<message>", ...]}. dashboard.update checks the write permission and the
 * name (not empty, unique).
 */
class DashboardMenuRename extends CController {

	public function init(): void {
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput([
			'dashboardid' => 'required|db dashboard.dashboardid',
			'name' => 'required|not_empty|db dashboard.name'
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
		$result = API::Dashboard()->update([
			'dashboardid' => $this->getInput('dashboardid'),
			'name' => $this->getInput('name')
		]);

		$this->respond($result ? ['success' => true] : ['error' => self::messages() ?: [_('Cannot update dashboard')]]);
	}

	private static function messages(): array {
		return function_exists('get_and_clear_messages') ? array_column(get_and_clear_messages(), 'message') : [];
	}

	private function respond(array $data): void {
		$this->setResponse(new CControllerResponseData(['main_block' => json_encode($data)]));
	}
}
