<?php
namespace Alkamy\CustomTypes\Tests\Unit;

use Alkamy\CustomTypes\Service\HistoricalFieldReader;
use PHPUnit\Framework\TestCase;
final class HistoricalFieldReaderTest extends TestCase {
	public function test_flat_rows_do_not_mutate_the_source(): void {
		$a      = array(
			'rules'        => 2,
			'rules_0_day'  => '20260131',
			'rules_1_day'  => '20260230',
			'rules_0_show' => '0',
			'rules_1_show' => '1',
		);
		$get    = static fn( string $key )=>$a[ $key ] ?? null;
		$reader = new HistoricalFieldReader();
		$f      = array(
			'name'       => 'rules',
			'type'       => 'repeater',
			'sub_fields' => array(
				array(
					'type' => 'tab',
					'name' => 'control',
				),
				array(
					'type'          => 'date',
					'name'          => 'day',
					'return_format' => 'm/d/Y',
				),
				array(
					'type' => 'toggle',
					'name' => 'show',
				),
			),
		);
		$this->assertSame(
			array(
				array(
					'day'  => '01/31/2026',
					'show' => false,
				),
				array(
					'day'  => '20260230',
					'show' => true,
				),
			),
			$reader->read( $f, $get )
		);
		$this->assertFalse( $reader->read( $f, static fn()=>0 ) );
		$this->assertNull(
			$reader->read(
				array(
					'type' => 'password',
					'name' => 'rules',
				),
				$get
			)
		);
		$this->assertSame( '20260131', $a['rules_0_day'] );
	}
}
