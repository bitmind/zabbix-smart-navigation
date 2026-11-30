<?php declare(strict_types = 0);

namespace Modules\UsabilityPack\Actions;

use API;
use CArrayHelper;
use CController;
use CControllerResponseData;
use CRoleHelper;
use RuntimeException;
use Throwable;

/**
 * usabilitypack.hoststatus: availability of the interfaces and discovery status of a host (JSON), as the native HTML of the
 * list of Data collection > Hosts.
 */
class UsabilityPackHostStatus extends CController {

	// Public: matches CController::init() in Zabbix 7.0 (a protected override can be a fatal error there).
	public function init(): void {
		// Read only.
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput(['hostid' => 'required|db hosts.hostid']);

		if (!$ret) {
			$this->respond(['error' => _('Incorrect request.')]);
		}

		return $ret;
	}

	protected function checkPermissions(): bool {
		return $this->checkAccess(CRoleHelper::UI_CONFIGURATION_HOSTS);
	}

	protected function doAction(): void {
		try {
			$this->respond(self::getStatus($this->getInput('hostid')));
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

	private static function getStatus(string $hostid): array {
		$host = self::getHost($hostid);

		return [
			'interfaces' => getHostAvailabilityTable(self::getInterfaces($host))->toString(),
			'discovery' => self::getDiscovery($host)
		];
	}

	private static function getHost(string $hostid): array {
		$options = [
			'output' => ['hostid', 'status', 'flags', 'active_available'],
			'selectInterfaces' => ['interfaceid', 'main', 'type', 'useip', 'ip', 'dns', 'port', 'available', 'error', 'details'],
			'selectDiscoveryRule' => ['name'],
			'hostids' => $hostid
		];

		// 8.0, 7.0. The other one is an error, or an unknown option that is ignored.
		foreach (['selectDiscoveryData' => 'discoveryData', 'selectHostDiscovery' => 'hostDiscovery'] as $option => $field) {
			$hosts = API::Host()->get($options + [$option => ['status', 'ts_delete', 'ts_disable', 'disable_source']]);

			if ($hosts && array_key_exists($field, $hosts[0])) {
				return ['discovery' => $hosts[0][$field]] + $hosts[0];
			}

			get_and_clear_messages();
		}

		throw new RuntimeException('Host not found or not readable.');
	}

	// As in the list of the hosts: main interfaces first, active checks if there are items of that type.
	private static function getInterfaces(array $host): array {
		$interfaces = $host['interfaces'];
		$counts = getEnabledItemsCountByInterfaceIds(array_column($interfaces, 'interfaceid'));

		CArrayHelper::sort($interfaces, [['field' => 'main', 'order' => ZBX_SORT_DOWN]]);

		foreach ($interfaces as &$interface) {
			$interface['has_enabled_items'] = ($counts[$interface['interfaceid']] ?? 0) > 0;
		}
		unset($interface);

		if ((getEnabledItemTypeCountByHostId(ITEM_TYPE_ZABBIX_ACTIVE, [$host['hostid']])[$host['hostid']] ?? 0) > 0) {
			$interfaces[] = [
				'type' => INTERFACE_TYPE_AGENT_ACTIVE,
				'available' => $host['active_available'],
				'has_enabled_items' => true,
				'error' => ''
			];
		}

		return $interfaces;
	}

	// Discovered host: native indicator if it is not discovered anymore, otherwise its discovery rule.
	private static function getDiscovery(array $host): string {
		if ($host['flags'] != ZBX_FLAG_DISCOVERY_CREATED) {
			return '';
		}

		$discovery = $host['discovery'];
		$disabled = $host['status'] == HOST_STATUS_NOT_MONITORED;

		if ($discovery && $discovery['status'] == ZBX_LLD_STATUS_LOST) {
			$indicator = getLldLostEntityIndicator(time(), (int) $discovery['ts_delete'], (int) $discovery['ts_disable'],
				$disabled ? (string) $discovery['disable_source'] : '', $disabled, _('host')
			);

			return $indicator !== null ? $indicator->toString() : '';
		}

		return makeInformationIcon(_('Discovered by').': '.($host['discoveryRule']
			? $host['discoveryRule']['name']
			: _('Inaccessible discovery rule')
		))->toString();
	}
}
