<?php declare(strict_types = 0);

namespace Modules\BigPicture\Actions;

use API;
use CController;
use CControllerResponseData;
use CParser;
use CRangeTimeParser;
use CRoleHelper;
use CScreenProblem;
use CSettingsHelper;
use CSeverityHelper;
use CTabFilterProfile;
use CWebUser;
use Modules\BigPicture\Includes\Statistics;
use ReflectionMethod;
use RuntimeException;
use Throwable;

/**
 * bigpicture.data: statistics of the problems that match the filter of Monitoring > Problems (JSON).
 *
 * The problems are read with CScreenProblem::getData(), the function of the native list: same filter, permissions and
 * search limit (the newest problems are kept). The list itself is not read: all its pages are counted.
 */
class BigPictureData extends CController {

	private const FILTER_IDX = 'web.monitoring.problem';

	private const CONFIG_DEFAULTS = [
		'component_tag' => 'component',
		'top_host_groups' => 14,
		'top_triggers' => 10,
		'top_tags' => 8,
		'top_tag_values' => 5
	];

	private const EVENTS_PER_REQUEST = 5000;

	// Public: matches CController::init() in Zabbix 7.0 (a protected override can be a fatal error there).
	public function init(): void {
		// Read only.
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		// Query string of the Problems page (POST: it can be long).
		$ret = $this->validateInput(['filter' => 'string']);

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
			parse_str(ltrim($this->getInput('filter', ''), '?'), $params);

			$filter = self::getFilter($params);

			$this->respond($filter['show'] == TRIGGERS_OPTION_ALL
				? $this->getStatistics($filter)
				: ['supported' => false]
			);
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

	private function getStatistics(array $filter): array {
		$config = self::readConfig();
		$limit = (int) CSettingsHelper::get(CSettingsHelper::SEARCH_LIMIT);
		$now = time();

		[$problems, $truncated] = self::getProblems($filter, $limit);

		// The future part of the period (for example "this month") is always empty.
		$till = max($filter['from'], min($filter['to'], $now));

		$hosts = self::getHosts($problems);
		$component = Statistics::tagValues($problems, $config['component_tag']);

		return [
			'supported' => true,
			// Seconds, 0 = no automatic refresh.
			'refresh' => (int) CWebUser::getRefresh(),
			'truncated' => $truncated,
			'limit' => $limit,
			'period' => [
				'label' => zbx_date2str(DATE_TIME_FORMAT, $filter['from'])." \u{2013} "
					.zbx_date2str(DATE_TIME_FORMAT, $filter['to'])
			],
			'severity_names' => array_map([CSeverityHelper::class, 'getName'], range(0, TRIGGER_SEVERITY_COUNT - 1)),
			'events' => Statistics::events($problems),
			'show_suppressed' => (bool) $filter['show_suppressed'],
			'show_symptoms' => (bool) $filter['show_symptoms'],
			'severities' => Statistics::severities($problems),
			'hosts' => Statistics::hosts($problems),
			'durations' => Statistics::durations($problems, $now),
			'time_distribution' => self::addTimes(Statistics::timeDistribution($problems, $filter['from'], $till)),
			'timeline' => self::addTimes(Statistics::timeline($problems, $filter['from'], $till)),
			'host_groups' => Statistics::hostGroups($problems, array_column($hosts, 'groups', 'hostid'),
				$config['top_host_groups']
			),
			'component_tag' => $config['component_tag'],
			'component' => $component,
			'triggers' => self::addTriggers(Statistics::triggers($problems, $config['top_triggers'])),
			'tags' => Statistics::tags($problems, $config['top_tags'], $config['top_tag_values'])
		];
	}

	/**
	 * @return array  [problems in the format of Statistics, whether the search limit was exceeded]
	 */
	private static function getProblems(array $filter, int $limit): array {
		$data = self::getScreenData($filter, $limit);
		$truncated = count($data['problems']) > $limit;
		$list = array_slice($data['problems'], 0, $limit, true);
		$events = [];
		$r_events = [];

		foreach (array_chunk(array_keys($list), self::EVENTS_PER_REQUEST) as $eventids) {
			$events += self::checked(API::Event()->get([
				'output' => ['eventid', 'r_eventid', 'acknowledged', 'suppressed'],
				'selectTags' => ['tag', 'value'],
				'source' => EVENT_SOURCE_TRIGGERS,
				'object' => EVENT_OBJECT_TRIGGER,
				'eventids' => $eventids,
				'preservekeys' => true
			]));
		}

		$r_eventids = array_values(array_unique(array_filter(array_column($events, 'r_eventid'))));

		foreach (array_chunk($r_eventids, self::EVENTS_PER_REQUEST) as $eventids) {
			$r_events += self::checked(API::Event()->get([
				'output' => ['eventid', 'clock', 'userid'],
				'source' => EVENT_SOURCE_TRIGGERS,
				'object' => EVENT_OBJECT_TRIGGER,
				'eventids' => $eventids,
				'preservekeys' => true
			]));
		}

		$problems = [];

		foreach ($list as $eventid => $problem) {
			// Deleted in the meantime (housekeeper).
			if (!array_key_exists($eventid, $events)) {
				continue;
			}

			$event = $events[$eventid];
			$r_event = $r_events[$event['r_eventid']] ?? ['clock' => 0, 'userid' => 0];

			$problems[] = [
				'eventid' => (string) $eventid,
				'triggerid' => (string) $problem['objectid'],
				'clock' => (int) $problem['clock'],
				'severity' => (int) $problem['severity'],
				'r_clock' => (int) $r_event['clock'],
				'closed' => $r_event['userid'] != 0,
				'acknowledged' => $event['acknowledged'] == EVENT_ACKNOWLEDGED,
				'suppressed' => $event['suppressed'] == ZBX_PROBLEM_SUPPRESSED_TRUE,
				'symptom' => $problem['cause_eventid'] != 0,
				'tags' => $event['tags'],
				'hostids' => array_column($data['triggers'][$problem['objectid']]['hosts'], 'hostid')
			];
		}

		return [$problems, $truncated];
	}

	/**
	 * CScreenProblem::getData($filter, $limit) in 7.0, ($filter, $column_options, $limit) in 8.0.
	 */
	private static function getScreenData(array $filter, int $limit): array {
		$arguments = [];

		foreach ((new ReflectionMethod(CScreenProblem::class, 'getData'))->getParameters() as $parameter) {
			$values = ['filter' => $filter, 'column_options' => [], 'limit' => $limit];

			if (array_key_exists($parameter->getName(), $values)) {
				$arguments[] = $values[$parameter->getName()];
			}
			elseif (!$parameter->isOptional()) {
				throw new RuntimeException('Unknown parameter of CScreenProblem::getData(): '.$parameter->getName());
			}
			else {
				break;
			}
		}

		return CScreenProblem::getData(...$arguments);
	}

	/**
	 * @return array  [['hostid' => ..., 'groups' => [groupid => name]], ...]
	 */
	private static function getHosts(array $problems): array {
		$hostids = [];

		foreach ($problems as $problem) {
			$hostids += array_flip($problem['hostids']);
		}

		$hosts = $hostids
			? self::checked(API::Host()->get([
				'output' => ['hostid'],
				'selectHostGroups' => ['groupid', 'name'],
				'hostids' => array_keys($hostids)
			]))
			: [];

		return array_map(static fn(array $host): array => [
			'hostid' => $host['hostid'],
			'groups' => array_column($host['hostgroups'], 'name', 'groupid')
		], $hosts);
	}

	private static function addTriggers(array $items): array {
		$triggers = $items
			? self::checked(API::Trigger()->get([
				'output' => ['triggerid', 'description', 'priority'],
				'selectHosts' => ['name'],
				'expandDescription' => true,
				'triggerids' => array_column($items, 'triggerid'),
				'preservekeys' => true
			]))
			: [];

		$result = [];

		foreach ($items as $item) {
			if (array_key_exists($item['triggerid'], $triggers)) {
				$trigger = $triggers[$item['triggerid']];

				$result[] = $item + [
					'name' => $trigger['description'],
					'severity' => (int) $trigger['priority'],
					'hosts' => array_column($trigger['hosts'], 'name')
				];
			}
		}

		return $result;
	}

	/**
	 * Adds to the buckets: label, short label (axis), limits in the format of the time selector.
	 */
	private static function addTimes(array $data): array {
		$formats = ['day' => [DATE_FORMAT, 'm-d'], 'week' => [DATE_FORMAT, 'm-d'], 'month' => ['M Y', 'M Y']];

		if ($data['step'] === 'hour') {
			$format = ['Y-m-d H:00', 'H:00'];
		}
		else {
			$format = $formats[$data['step']] ?? [DATE_TIME_FORMAT, 'H:i'];
		}

		$day = null;

		foreach ($data['items'] as &$item) {
			$item['label'] = zbx_date2str($format[0], $item['from']);
			$item['short'] = zbx_date2str($format[1], $item['from']);

			// Hours and minutes: the date at the first bar of each day.
			if ($format[1] === 'H:i' && $day !== date('Y-m-d', $item['from'])) {
				$day = date('Y-m-d', $item['from']);
				$item['day'] = zbx_date2str('m-d', $item['from']);
			}

			// The shortest period of the time selector is one minute.
			$to = max($item['to'], $item['from'] + ZBX_MIN_PERIOD);

			$item['select_from'] = date(ZBX_FULL_DATE_TIME, $item['from']);
			$item['select_to'] = date(ZBX_FULL_DATE_TIME, $to);
		}
		unset($item);

		return $data;
	}

	/**
	 * Filter of the page. After "Apply" the URL holds all the fields of the form (empty lists are missing), without
	 * them the page shows the filter saved in the user profile. Never writes the profile.
	 */
	private static function getFilter(array $params): array {
		$defaults = [
			'show' => TRIGGERS_OPTION_RECENT_PROBLEM,
			'groupids' => [],
			'hostids' => [],
			'triggerids' => [],
			'name' => '',
			'severities' => [],
			'age_state' => 0,
			'age' => 14,
			'inventory' => [],
			'evaltype' => TAG_EVAL_TYPE_AND_OR,
			'tags' => [],
			'show_symptoms' => 0,
			'show_suppressed' => 0,
			'acknowledgement_status' => ZBX_ACK_STATUS_ALL,
			'acknowledged_by_me' => 0,
			'filter_custom_time' => 0,
			'from' => '',
			'to' => ''
		];

		$profile = (new CTabFilterProfile(self::FILTER_IDX, $defaults))->read();

		$source = array_key_exists('show', $params)
			? $params
			: $params + $profile->getTabFilter($profile->selected);

		$filter = $defaults;

		foreach ($defaults as $name => $default) {
			if (array_key_exists($name, $source) && is_array($source[$name]) == is_array($default)) {
				$filter[$name] = $source[$name];
			}
		}

		foreach (['groupids', 'hostids', 'triggerids', 'severities'] as $name) {
			$filter[$name] = array_values(array_filter($filter[$name], 'is_string'));
		}

		$filter['tags'] = array_values(array_filter($filter['tags'], static fn($row): bool =>
			is_array($row) && isset($row['tag'], $row['value'], $row['operator']) && $row['tag'] !== ''
		));
		$filter['inventory'] = array_values(array_filter($filter['inventory'], static fn($row): bool =>
			is_array($row) && isset($row['field'], $row['value']) && $row['field'] !== '' && $row['value'] !== ''
		));

		if ($filter['filter_custom_time']) {
			$filter['show'] = TRIGGERS_OPTION_ALL;
		}
		else {
			// The time selector of the page is kept in the profile.
			$filter['from'] = $profile->from;
			$filter['to'] = $profile->to;
		}

		$filter['from'] = self::parseTime((string) $filter['from'], true);
		$filter['to'] = self::parseTime((string) $filter['to'], false);

		return $filter;
	}

	private static function parseTime(string $value, bool $is_start): int {
		$parser = new CRangeTimeParser();

		if ($parser->parse($value) != CParser::PARSE_SUCCESS) {
			throw new RuntimeException('Incorrect time: '.$value);
		}

		return $parser->getDateTime($is_start)->getTimestamp();
	}

	// API calls return false on error.
	private static function checked($result): array {
		if (!is_array($result)) {
			throw new RuntimeException('API request failed.');
		}

		return $result;
	}

	/**
	 * config.json of the module (JSON with // comments on their own line), merged over CONFIG_DEFAULTS: unknown keys
	 * and wrong types are ignored.
	 */
	private static function readConfig(?string $file = null): array {
		$config = self::CONFIG_DEFAULTS;
		$file ??= dirname(__DIR__).'/config.json';

		if (!is_readable($file)) {
			return $config;
		}

		$data = json_decode(preg_replace('#^\s*//.*$#m', '', (string) file_get_contents($file)), true);

		if (!is_array($data)) {
			error_log('[big-picture] config.json is not valid, defaults used');

			return $config;
		}

		foreach (self::CONFIG_DEFAULTS as $key => $default) {
			if (array_key_exists($key, $data) && gettype($data[$key]) === gettype($default)
					&& (!is_int($default) || $data[$key] > 0) && $data[$key] !== '') {
				$config[$key] = $data[$key];
			}
		}

		return $config;
	}
}
