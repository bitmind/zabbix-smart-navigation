<?php declare(strict_types = 0);

namespace Modules\UsabilityPack\Actions;

use API;
use CController;
use CControllerResponseData;
use CRoleHelper;
use Throwable;

/**
 * usabilitypack.formhost: host or template of the object of a configuration form (JSON: name, template, address of the main
 * interface, names of the groups; null if not readable).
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
				'output' => ['hostid', 'name', 'status'],
				'templated_hosts' => true,
				'limit' => 1
			]);

			$this->respond(['host' => $hosts ? self::getDetails($hosts[0]) : null]);
		}
		catch (Throwable $e) {
			error_log('[usability-pack] '.$e->getMessage().' ('.$e->getFile().':'.$e->getLine().')');

			get_and_clear_messages();
			$this->respond(['error' => _('Unexpected server error.')]);
		}
	}

	private static function getDetails(array $host): array {
		$is_template = $host['status'] == HOST_STATUS_TEMPLATE;
		$address = '';

		if ($is_template) {
			$templates = API::Template()->get([
				'output' => [],
				'selectTemplateGroups' => ['name'],
				'templateids' => $host['hostid']
			]);
			$groups = $templates ? $templates[0]['templategroups'] : [];
		}
		else {
			$hosts = API::Host()->get([
				'output' => [],
				'selectHostGroups' => ['name'],
				'selectInterfaces' => ['type', 'main', 'useip', 'ip', 'dns', 'port'],
				'hostids' => $host['hostid']
			]);
			$groups = $hosts ? $hosts[0]['hostgroups'] : [];

			// Main interface, in the order of the lists of hosts: agent, SNMP, JMX, IPMI.
			foreach ([INTERFACE_TYPE_AGENT, INTERFACE_TYPE_SNMP, INTERFACE_TYPE_JMX, INTERFACE_TYPE_IPMI] as $type) {
				foreach ($hosts ? $hosts[0]['interfaces'] : [] as $interface) {
					if ($interface['type'] == $type && $interface['main'] == INTERFACE_PRIMARY) {
						$address = $interface['useip'] == INTERFACE_USE_IP ? $interface['ip'] : $interface['dns'];
						break 2;
					}
				}
			}
		}

		$names = array_column($groups, 'name');
		natcasesort($names);

		return [
			'name' => $host['name'],
			'template' => $is_template,
			'address' => $address,
			'groups' => array_values($names)
		];
	}

	private function respond(array $data): void {
		$this->setResponse(new CControllerResponseData(['main_block' => json_encode($data)]));
	}
}
