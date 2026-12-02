<?php

header( 'Content-Type: application/json; charset=utf-8' );
header( 'X-Content-Type-Options: nosniff' );
header( 'Cache-Control: no-store' );

function send_json( array $payload, int $status = 200 ): void
{
	http_response_code( $status );
	$json	= json_encode( $payload, JSON_INVALID_UTF8_SUBSTITUTE );
	if( $json === false )
	{
		http_response_code( 500 );
		$json	= json_encode( array( 'success' => 0, 'error' => "Unable to encode the result: " . json_last_error_msg() ) );
	}
	echo $json;
	exit;
}

function send_error( string $message, int $status = 400 ): void
{
	send_json( array( 'success' => 0, 'error' => $message ), $status );
}

if( $_SERVER['REQUEST_METHOD'] !== 'POST' )
{
	header( 'Allow: POST' );
	send_error( "Only POST requests are allowed", 405 );
}

if( empty( $_FILES['file'] ) || !is_array( $_FILES['file'] ) )
{
	send_error( "No file was uploaded" );
}

$error	= $_FILES['file']['error'];
if( $error !== UPLOAD_ERR_OK )
{
	switch( $error )
	{
		case UPLOAD_ERR_INI_SIZE:
		case UPLOAD_ERR_FORM_SIZE:
			send_error( "The uploaded file exceeds the server limitation (" . ini_get( 'upload_max_filesize' ) . "B max.)", 413 );
		case UPLOAD_ERR_PARTIAL:
			send_error( "The uploaded file was only partially uploaded" );
		case UPLOAD_ERR_NO_FILE:
			send_error( "No file was uploaded" );
		case UPLOAD_ERR_NO_TMP_DIR:
			send_error( "Missing a temporary folder", 500 );
		case UPLOAD_ERR_CANT_WRITE:
			send_error( "Failed to write file to disk", 500 );
		case UPLOAD_ERR_EXTENSION:
			send_error( "A PHP extension stopped the file upload", 500 );
		default:
			send_error( "Unknown upload error", 500 );
	}
}

$tmpName	= $_FILES['file']['tmp_name'];
if( !is_uploaded_file( $tmpName ) )
{
	send_error( "Invalid upload" );
}

// The file is read straight from PHP's temporary upload folder, it is never stored with the client provided name
$sar	= file_get_contents( $tmpName );
if( $sar === false )
{
	send_error( "Unable to read the uploaded file", 500 );
}

if( strpos( $sar, "\0" ) !== false )
{
	send_error( "The uploaded file is not a text file" );
}

require_once( dirname( __FILE__ ) . '/../includes/parseSA.php' );

try
{
	$result	= parse_sar_info( $sar );
}
catch( Throwable $e )
{
	send_error( "Unable to parse this file, is it a sar text export?", 500 );
}

send_json( $result, $result['success'] ? 200 : 422 );

?>