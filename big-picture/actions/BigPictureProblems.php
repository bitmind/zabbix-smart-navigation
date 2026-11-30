<?php declare(strict_types = 0);

namespace Modules\BigPicture\Actions;

use API;
use APP;
use CArrayHelper;
use CController;
use CControllerResponseData;
use CMacrosResolverHelper;
use CRoleHelper;
use CWebUser;
use RuntimeException;
use Throwable;

/**
 * bigpicture.problems: list of some problems (JSON), in the table of the native popups ("Problems by severity").
 */
class BigPictureProblems extends CController {

	// Public: matches CController::init() in Zabbix 7.0 (a protected override can be a fatal error there).
	public function init(): void {
		// Read only.
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput(['eventids' => 'required|array_db events.eventid']);

		if ($ret && count($this->getInput('eventids')) > ZBX_WIDGET_ROWS) {
			$ret = false;
		}

		if (!$ret) {
			$this->respond(['error' => _('Incorrect request.')]);
		}

		return $ret;
	}

	protected function checkPermissions(): bool {
		return $this->checkAccess(CRoleHelper::UI_MONITORING_PROBLEMS);
	}

	protected function doAction(): void {
		try {
			$this->respond($this->getProblems());
		}
		catch (Throwable $e) {
			error_log('[big-picture] '.$e->getMessage().' ('.$e->getFile().':'.$e->getLine().')');

			// Messages of the failed API calls, if any.
			$this->respond(['error' => implode("\n", array_column(get_and_clear_messages(), 'message'))
				?: _('Unexpected server error.')
			]);
		}
	}

	private function respond(array $data): void {
		$this->setResponse(new CControllerResponseData(['main_block' => json_encode($data)]));
	}

	/**
	 * @return array  ['html' => table, 'recovery_label' => header, 'recoveries' => one per row: null, or ['time',
	 *                'duration'] of a resolved problem (the duration of the native table is the time passed until now)]
	 */
	private function getProblems(): array {
		$problems = self::checked(API::Event()->get([
			'output' => ['eventid', 'r_eventid', 'objectid', 'clock', 'ns', 'name', 'acknowledged', 'severity'],
			'selectAcknowledges' => ['userid', 'clock', 'message', 'action', 'old_severity', 'new_severity',
				'suppress_until'
			],
			'selectSuppressionData' => API_OUTPUT_EXTEND,
			'source' => EVENT_SOURCE_TRIGGERS,
			'object' => EVENT_OBJECT_TRIGGER,
			'value' => TRIGGER_VALUE_TRUE,
			'eventids' => $this->getInput('eventids'),
			'preservekeys' => true
		]));
		$triggers = self::checked(API::Trigger()->get([
			'output' => ['priority', 'manual_close', 'expression', 'recovery_mode', 'recovery_expression', 'opdata'],
			'selectHosts' => ['hostid', 'name'],
			'selectFunctions' => ['itemid'],
			'triggerids' => array_values(array_unique(array_column($problems, 'objectid'))),
			'preservekeys' => true
		]));

		// Deleted or not readable in the meantime.
		$problems = array_filter($problems, static fn(array $problem): bool =>
			array_key_exists($problem['objectid'], $triggers)
		);

		foreach ($triggers as &$trigger) {
			CArrayHelper::sort($trigger['hosts'], ['name']);
		}
		unset($trigger);

		$triggers = self::addItems($triggers);

		CArrayHelper::sort($problems, [
			['field' => 'clock', 'order' => ZBX_SORT_DOWN],
			['field' => 'ns', 'order' => ZBX_SORT_DOWN]
		]);

		// The tags are not shown.
		foreach ($problems as &$problem) {
			$problem['tags'] = [];
		}
		unset($problem);

		$actions = getEventsActionsIconsData($problems, $triggers);
		$users = $actions['userids']
			? self::checked(API::User()->get([
				'output' => ['username', 'name', 'surname'],
				'userids' => array_keys($actions['userids']),
				'preservekeys' => true
			]))
			: [];

		require_once APP::getRootDir().'/include/blocks.inc.php';

		$table = makeProblemsPopup($problems, $triggers, ['all_actions' => $actions['data'], 'users' => $users],
			['show_suppressed' => 1, 'show_opdata' => OPERATIONAL_DATA_SHOW_SEPARATELY], [
				'ui_problems' => true,
				'add_comments' => CWebUser::checkAccess(CRoleHelper::ACTIONS_ADD_PROBLEM_COMMENTS),
				'change_severity' => CWebUser::checkAccess(CRoleHelper::ACTIONS_CHANGE_SEVERITY),
				'acknowledge' => CWebUser::checkAccess(CRoleHelper::ACTIONS_ACKNOWLEDGE_PROBLEMS),
				'close' => CWebUser::checkAccess(CRoleHelper::ACTIONS_CLOSE_PROBLEMS),
				'suppress' => CWebUser::checkAccess(CRoleHelper::ACTIONS_SUPPRESS_PROBLEMS)
			]
		);

		return [
			'html' => $table->toString(),
			'recovery_label' => _('Recovery time'),
			'recoveries' => self::getRecoveries($problems)
		];
	}

	// Items of the triggers, in the order of the expression: operational data not set in the trigger = latest values.
	private static function addItems(array $triggers): array {
		$items = $triggers
			? CArrayHelper::renameObjectsKeys(self::checked(API::Item()->get([
				'output' => ['itemid', 'hostid', 'name_resolved', 'key_', 'value_type', 'units'],
				'selectValueMap' => ['mappings'],
				'triggerids' => array_keys($triggers),
				'webitems' => true,
				'preservekeys' => true
			])), ['name_resolved' => 'name'])
			: [];

		foreach ($triggers as &$trigger) {
			$trigger['items'] = array_values(array_intersect_key($items,
				array_flip(array_column($trigger['functions'], 'itemid'))
			));
			unset($trigger['functions']);
		}
		unset($trigger);

		return CMacrosResolverHelper::sortItemsByExpressionOrder($triggers);
	}

	private static function getRecoveries(array $problems): array {
		$r_eventids = array_filter(array_column($problems, 'r_eventid'));
		$r_events = $r_eventids
			? self::checked(API::Event()->get([
				'output' => ['eventid', 'clock'],
				'source' => EVENT_SOURCE_TRIGGERS,
				'object' => EVENT_OBJECT_TRIGGER,
				'eventids' => array_values(array_unique($r_eventids)),
				'preservekeys' => true
			]))
			: [];
		$today = strtotime('today');
		$recoveries = [];

		foreach ($problems as $problem) {
			$r_clock = $r_events[$problem['r_eventid']]['clock'] ?? null;

			// Format of the native Time column.
			$recoveries[] = $r_clock !== null
				? [
					'time' => zbx_date2str($r_clock >= $today ? TIME_FORMAT_SECONDS : DATE_TIME_FORMAT_SECONDS, $r_clock),
					'duration' => zbx_date2age($problem['clock'], $r_clock)
				]
				: null;
		}

		return $recoveries;
	}

	// API calls return false on error.
	private static function checked($result): array {
		if (!is_array($result)) {
			throw new RuntimeException('API request failed.');
		}

		return $result;
	}
}
