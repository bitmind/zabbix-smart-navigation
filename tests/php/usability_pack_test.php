<?php
// Usability pack: config.json and assets of the enabled tweaks. Run: php tests/php/usability_pack_test.php
namespace Zabbix\Core {
	class CModule {}
}

namespace {
	require __DIR__.'/stubs.php';
	require __DIR__.'/../../usability-pack/Module.php';
	require __DIR__.'/../../usability-pack/includes/LatestSort.php';

	use Modules\UsabilityPack\Includes\LatestSort;
	use Modules\UsabilityPack\Module;

	$class = new ReflectionClass(Module::class);
	$read = $class->getMethod('readConfig');
	$assets = $class->getMethod('tweakAssets');
	$folder = __DIR__.'/../../usability-pack';

	$tweaks = [
		'one' => ['default' => true, 'js' => ['one.js'], 'css' => ['one.css']],
		'two' => ['default' => true, 'css' => ['two.css']],
		'three' => ['default' => false, 'js' => ['three.js']]
	];
	$defaults = ['one' => true, 'two' => true, 'three' => false];

	check('missing file', $read->invoke(null, $tweaks, '/nonexistent'), $defaults);

	$file = tempnam(sys_get_temp_dir(), 'up');
	file_put_contents($file, "// comment\n{\n\t// comment\n\t\"one\": false, \"two\": \"no\", \"three\": true, \"x\": true\n}");
	$config = $read->invoke(null, $tweaks, $file);
	check('wrong types and unknown ids ignored', $config, ['one' => false, 'two' => true, 'three' => true]);
	check('only the enabled tweaks', $assets->invoke(null, $tweaks, $config),
		['css' => ['usability-pack.css', 'two.css'], 'js' => ['pages.js', 'usability-pack.js', 'three.js']]
	);

	file_put_contents($file, '{');
	ini_set('error_log', '/dev/null');
	check('not valid', $read->invoke(null, $tweaks, $file), $defaults);
	unlink($file);

	check('no tweaks', $assets->invoke(null, [], []), ['css' => [], 'js' => []]);

	// The shipped config.json lists every tweak, with its default; the files exist.
	$shipped = json_decode(preg_replace('#^\s*//.*$#m', '', file_get_contents($folder.'/config.json')), true);
	check('shipped config.json = defaults', $shipped, array_map(static fn(array $tweak): bool => $tweak['default'],
		Module::TWEAKS
	));

	foreach (Module::TWEAKS as $id => $tweak) {
		foreach (['js', 'css'] as $type) {
			foreach ($tweak[$type] ?? [] as $name) {
				check($id.': '.$name, is_file($folder.'/assets/'.$type.'/'.$name), true);
			}
		}
	}

	$order = (new ReflectionClass(LatestSort::class))->getMethod('order');
	$values = ['a' => 10.0, 'b' => null, 'c' => 'x10', 'd' => 9.0, 'e' => 'X9', 'f' => 9.0];

	check('last values, ascending', array_keys($order->invoke(null, $values, false)), ['d', 'f', 'a', 'e', 'c', 'b']);
	check('last values, descending', array_keys($order->invoke(null, $values, true)), ['c', 'e', 'a', 'd', 'f', 'b']);

	done();
}
