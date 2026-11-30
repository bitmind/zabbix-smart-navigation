<?php declare(strict_types = 0);

namespace Modules\UsabilityPack\Actions;

use API;
use CController;
use CControllerResponseData;
use CParser;
use CRangeTimeParser;
use CRoleHelper;
use CScreenProblem;
use CSettingsHelper;
use CTabFilterProfile;
use ReflectionMethod;
use RuntimeException;
use Throwable;

/**
 * usabilitypack.problemcounts: how many problems match the filter of Monitoring > Problems only with "Show symptoms" or
 * "Show suppressed problems".
 *
 * The problems are read with the function of the native list. getFilter() and getScreenData() are copied from the Big
 * picture module: each module works on its own.
 */
class UsabilityPackProblemCounts extends CController {

	private const FILTER_IDX = 'web.monitoring.problem';

	private const EVENTS_PER_REQUEST = 5000;

	// Newest problems read: more than the search limit of the list, whose newest problems can be all of the other kind.
	private const LIMIT = 10000;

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

			$this->respond(self::getCounts(self::getFilter($params)));
		}
		catch (Throwable $e) {
			error_log('[usability-pack] '.$e->getMessage().' ('.$e->getFile().':'.$e->getLine().')');

			// Messages of the failed API calls, if any.
			$this->respond(['error' => implode("\n", array_column(get_and_clear_messages(), 'message'))
				?: _('Unexpected server error.')
			]);
		}
	}

	private function respond(array $data): void {
		$this->setResponse(new CControllerResponseData(['main_block' => json_encode($data)]));
	}

	private static function getCounts(array $filter): array {
		$show_symptoms = (bool) $filter['show_symptoms'];
		$show_suppressed = (bool) $filter['show_suppressed'];
		$limit = max(self::LIMIT, (int) CSettingsHelper::get(CSettingsHelper::SEARCH_LIMIT));

		// With both, then each one is counted as the native filter would.
		$problems = self::getScreenData(['show_symptoms' => 1, 'show_suppressed' => 1] + $filter, $limit)['problems'];
		$truncated = count($problems) > $limit;
		$problems = array_slice($problems, 0, $limit, true);
		$suppressed = [];

		foreach (array_chunk(array_keys($problems), self::EVENTS_PER_REQUEST) as $eventids) {
			$events = API::Event()->get([
				'output' => ['eventid', 'suppressed'],
				'source' => EVENT_SOURCE_TRIGGERS,
				'object' => EVENT_OBJECT_TRIGGER,
				'eventids' => $eventids
			]);

			if (!is_array($events)) {
				throw new RuntimeException('API request failed.');
			}

			$suppressed += array_column($events, 'suppressed', 'eventid');
		}

		$counts = ['symptoms' => 0, 'suppressed' => 0, 'limit' => $truncated ? $limit : 0];

		foreach ($problems as $eventid => $problem) {
			$is_symptom = $problem['cause_eventid'] != 0;
			$is_suppressed = ($suppressed[$eventid] ?? 0) == ZBX_PROBLEM_SUPPRESSED_TRUE;

			$counts['symptoms'] += (int) ($is_symptom && ($show_suppressed || !$is_suppressed));
			$counts['suppressed'] += (int) ($is_suppressed && ($show_symptoms || !$is_symptom));
		}

		return $counts;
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
}
