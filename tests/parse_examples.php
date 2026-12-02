<?php

// Smoke test of the sar parser: php tests/parse_examples.php

require_once( dirname( __FILE__ ) . '/../includes/parseSA.php' );

$failures	= 0;
$check = function ( bool $condition, string $label ) use ( &$failures ) {
	echo ( $condition ? "ok   " : "FAIL " ) . $label . "\n";
	if( !$condition )
	{
		$failures++;
	}
};

foreach( glob( dirname( __FILE__ ) . '/../examples/*.txt' ) as $file )
{
	$result	= parse_sar_info( file_get_contents( $file ) );
	$check( $result['success'] === 1 && !empty( $result['data'] ), basename( $file ) );
}

// Same day exported twice : multiple days file
$sample	= file_get_contents( dirname( __FILE__ ) . '/../examples/sa31_server_rhel7.6.txt' );
$result	= parse_sar_info( $sample . "\n\n" . str_replace( '12/31/2019', '01/01/2020', $sample ) );
$check( $result['success'] === 1 && $result['infos']['nb_days'] === 2 && $result['infos']['server']['date'] === '2019-12-31, 2020-01-01', 'multiple days file' );

$check( parse_sar_info( '' )['success'] === 0, 'empty file is refused' );
$check( parse_sar_info( "not a sar file" )['success'] === 0, 'garbage is refused' );

exit( $failures ? 1 : 0 );
