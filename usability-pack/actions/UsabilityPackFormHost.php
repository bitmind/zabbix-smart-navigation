<?php declare(strict_types = 0);

namespace Modules\UsabilityPack\Actions;

use API;
use CController;
use CControllerResponseData;
use CRoleHelper;
use Throwable;

/**
 * usabilitypack.formhost: host or template of the object of a configuration form (JSON: name, template; null if not readable).
 */
class UsabilityPackFormHost extends CController {

	// Input => option of host.get.
	private const FIELDS = ['hostid' => 'hostids', 'itemid' => 'itemids', 'triggerid' => 'triggerids',
		'graphid' => 'graphids'
	];

	// Public: matches CController::init() in Zabbix 7.0 (a protected override can be a fatal error there).
	public function init(): void {
		// Read only.
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput(array_fill_keys(array_keys(self::FIELDS), 'id'))
			&& count($this->getInputAll()) == 1;

		if (!$ret) {
			$this->respond(['error' => _('Incorrect request.')]);
		}

		return $ret;
	}

	protected function checkPermissions(): bool {
		return $this->checkAccess(CRoleHelper::UI_CONFIGURATION_HOSTS)
			|| $this->checkAccess(CRoleHelper::UI_CONFIGURATION_TEMPLATES);
	}

	protected function doAction(): void {
		try {
			$options = [];

			foreach ($this->getInputAll() as $field => $id) {
				$options[self::FIELDS[$field]] = $id;
			}

			$hosts = API::Host()->get($options + [
				'output' => ['name', 'status'],
				'templated_hosts' => true,
				'limit' => 1
			]);

			$this->respond(['host' => $hosts
				? ['name' => $hosts[0]['name'], 'template' => $hosts[0]['status'] == HOST_STATUS_TEMPLATE]
				: null
			]);
		}
		catch (Throwable $e) {
			error_log('[usability-pack] '.$e->getMessage().' ('.$e->getFile().':'.$e->getLine().')');

			get_and_clear_messages();
			$this->respond(['error' => _('Unexpected server error.')]);
		}
	}

	private function respond(array $data): void {
		$this->setResponse(new CControllerResponseData(['main_block' => json_encode($data)]));
	}
}
