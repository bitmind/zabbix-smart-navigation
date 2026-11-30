<?php declare(strict_types = 0);

namespace Modules\UsabilityPack\Actions;

use API;
use CArrayHelper;
use CController;
use CControllerResponseData;
use CRoleHelper;
use CSpan;
use Throwable;

/**
 * usabilitypack.formstatus: status of the object of a configuration form (JSON), as the native HTML of the lists:
 * - host: availability of the interfaces, discovery status;
 * - item, trigger, lldrule, graph: not supported / unknown with its error, not discovered anymore.
 */
class UsabilityPackFormStatus extends CController {

	// Public: matches CController::init() in Zabbix 7.0 (a protected override can be a fatal error there).
	public function init(): void {
		// Read only.
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput([
			'type' => 'required|in host,item,trigger,lldrule,graph',
			'id' => 'required|id'
		]);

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
			$this->respond(['html' => self::getStatus($this->getInput('type'), $this->getInput('id'))]);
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

	private static function getStatus(string $type, string $id): string {
		switch ($type) {
			case 'host':
				$host = self::getObject(API::Host(), 'hostDiscovery', [
					'output' => ['hostid', 'status', 'flags', 'active_available'],
					'selectInterfaces' => ['interfaceid', 'main', 'type', 'useip', 'ip', 'dns', 'port', 'available', 'error',
						'details'
					],
					'selectDiscoveryRule' => ['name'],
					'hostids' => $id
				]);

				return $host
					? getHostAvailabilityTable(self::getInterfaces($host))->toString().self::getHostDiscovery($host)
					: '';

			case 'item':
				return self::getItemStatus(self::getObject(API::Item(), 'itemDiscovery', [
					'output' => ['status', 'state', 'error'],
					'itemids' => $id,
					'webitems' => true
				]), _('item'));

			case 'lldrule':
				// Discovered rules: 8.0 only.
				return self::getItemStatus(self::getObject(API::DiscoveryRule(), null, [
					'output' => ['status', 'state', 'error'],
					'itemids' => $id
				]), _('discovery rule'));

			case 'trigger':
				$trigger = self::getObject(API::Trigger(), 'triggerDiscovery', [
					'output' => ['status', 'state', 'error'],
					'triggerids' => $id
				]);

				if (!$trigger) {
					return '';
				}

				$html = '';

				if ($trigger['status'] == TRIGGER_STATUS_ENABLED && $trigger['state'] == TRIGGER_STATE_UNKNOWN) {
					$html = self::getState(triggerIndicator($trigger['status'], $trigger['state']),
						triggerIndicatorStyle($trigger['status'], $trigger['state']), $trigger['error']
					);
				}

				return $html.self::getLost($trigger, $trigger['status'] == TRIGGER_STATUS_DISABLED, _('trigger'));

			case 'graph':
				$graph = self::getObject(API::Graph(), 'graphDiscovery', [
					'output' => ['graphid'],
					'graphids' => $id
				], ['status', 'ts_delete']);

				return $graph && $graph['discovery'] && $graph['discovery']['status'] == ZBX_LLD_STATUS_LOST
					? getGraphLifetimeIndicator(time(), (int) $graph['discovery']['ts_delete'])->toString()
					: '';
		}

		return '';
	}

	/**
	 * Object with its discovery data in 'discovery'; null if not found (for example a prototype) or not readable.
	 *
	 * @param CApiWrapper $api
	 * @param string|null $field_70  Discovery data in 7.0; in 8.0 it is always discoveryData.
	 */
	private static function getObject($api, ?string $field_70, array $options,
			array $fields = ['status', 'ts_delete', 'ts_disable', 'disable_source']): ?array {
		$selects = ['selectDiscoveryData' => 'discoveryData'];

		if ($field_70 !== null) {
			$selects['select'.ucfirst($field_70)] = $field_70;
		}

		// An unknown option is an error, or it is ignored.
		foreach ($selects as $select => $field) {
			$objects = $api->get($options + [$select => $fields]);

			if ($objects && array_key_exists($field, $objects[0])) {
				return ['discovery' => $objects[0][$field]] + $objects[0];
			}

			get_and_clear_messages();
		}

		$objects = $api->get($options);

		return $objects ? ['discovery' => []] + $objects[0] : null;
	}

	private static function getItemStatus(?array $item, string $entity): string {
		if (!$item) {
			return '';
		}

		$html = '';

		if ($item['status'] == ITEM_STATUS_ACTIVE && $item['state'] == ITEM_STATE_NOTSUPPORTED) {
			$html = self::getState(itemIndicator($item['status'], $item['state']),
				itemIndicatorStyle($item['status'], $item['state']), $item['error']
			);
		}

		return $html.self::getLost($item, $item['status'] == ITEM_STATUS_DISABLED, $entity);
	}

	private static function getState(string $text, string $class, string $error): string {
		return (new CSpan($text))
			->addClass($class)
			->toString().($error !== '' ? makeErrorIcon($error)->toString() : '');
	}

	// Native warning of what is not discovered anymore.
	private static function getLost(array $object, bool $disabled, string $entity): string {
		$discovery = $object['discovery'];

		if (!$discovery || $discovery['status'] != ZBX_LLD_STATUS_LOST) {
			return '';
		}

		$indicator = getLldLostEntityIndicator(time(), (int) $discovery['ts_delete'], (int) $discovery['ts_disable'],
			$disabled ? (string) $discovery['disable_source'] : '', $disabled, $entity
		);

		return $indicator !== null ? $indicator->toString() : '';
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

	// Discovered host: native warning if it is not discovered anymore, otherwise its discovery rule.
	private static function getHostDiscovery(array $host): string {
		if ($host['flags'] != ZBX_FLAG_DISCOVERY_CREATED) {
			return '';
		}

		if ($host['discovery'] && $host['discovery']['status'] == ZBX_LLD_STATUS_LOST) {
			return self::getLost($host, $host['status'] == HOST_STATUS_NOT_MONITORED, _('host'));
		}

		return makeInformationIcon(_('Discovered by').': '.($host['discoveryRule']
			? $host['discoveryRule']['name']
			: _('Inaccessible discovery rule')
		))->toString();
	}
}
