<?php

/**
 * Parser for the text export of a sar file (sysstat) from Linux, AIX or Solaris.
 */
class SarParser
{
	/** @var array Parser configuration (see config.php) */
	private $cfg;

	/** @var array Parsed data, indexed by block name */
	private $out = array();

	/** @var int Number of reboot traces found */
	private $restart = 0;

	/** @var string[] Date and time of each reboot trace */
	private $restartList = array();

	/** @var string[] Cache for normalizeTime() */
	private $timeCache = array();

	public function __construct( array $cfg )
	{
		$this->cfg	= $cfg;
	}

	/**
	 * Parses the content of a sar export.
	 *
	 * @return array array( 'success' => 1, 'data' => ..., 'infos' => ... ) or array( 'success' => 0, 'error' => ... )
	 */
	public function parse( string $data ): array
	{
		$this->out		= array();
		$this->restart		= 0;
		$this->restartList	= array();

		// Data presentation
		$data	= preg_replace( "/(\r?\n){2,}/", "\n\n", $data );	// remove multiple empty lines by one
		$data	= trim( (string)$data );				// remove empty lines at start and end of file

		if( $data === '' )
		{
			return $this->error( "The file is empty" );
		}

		// First line
		$header	= rtrim( strtok( $data, "\n" ) );

		// OS detection
		$os	= "Linux";
		if( stripos( $header, "SunOS" ) !== false )
		{
			$os	= "Solaris";
		}
		else if( stripos( $header, "AIX" ) !== false )
		{
			$os	= "AIX";
		}

		// Dealing with server informations
		$server		= preg_split( '/\s+/', $header );
		$serverInfos	= $this->serverInfos( $os, $server );
		if( $serverInfos === null )
		{
			return $this->error( "Unable to read the sar header, this does not look like a sar text export" );
		}

		// Do we face a multiple days file ?
		$nbDays		= substr_count( $data, $serverInfos['hostname'] );

		if( $nbDays > 1 )
		{
			$hostname	= preg_quote( $serverInfos['hostname'], '/' );

			// Getting all the dates from the multiple sar exports
			preg_match_all( "/.*" . $hostname . ".*([0-9]{2,4}[\/\-][0-9]{2,4}[\/\-][0-9]{2,4}).*\n/", $data, $result );
			$dates	= $result[1];

			// Splitting sar exports from the data
			$split	= preg_split( "/.*" . $hostname . ".*\n/", $data );
			array_shift( $split );

			unset( $result, $data );

			// Extracting and formatting sar dates
			foreach( $dates as $index => $date )
			{
				$dates[$index]	= $this->extractDate( $date );
			}

			// Parsing data in ascending order
			asort( $dates );
			foreach( $dates as $index => $date )
			{
				if( isset( $split[$index] ) )
				{
					$this->parseData( $split[$index], $os, $date );
				}
			}

			$serverInfos['date']	= implode( ', ', $dates );
		}
		else
		{
			$serverInfos['date']	= $this->extractDate( $header );
			$this->parseData( $data, $os );
		}

		if( empty( $this->out ) )
		{
			return $this->error( "No usable sar data found in this file" );
		}

		return array(
			'success'	=> 1,
			'data'		=> $this->out,
			'infos'		=> array(
				'nb_days'	=> $nbDays,
				'server'	=> $serverInfos,
				'restart'	=> $this->restart,
				'restart_list'	=> implode( ', ', $this->restartList ),
			),
		);
	}

	private function error( string $message ): array
	{
		return array( 'success' => 0, 'error' => $message );
	}

	/**
	 * Extracts the server informations from the first line of a sar export.
	 *
	 * @return array|null null if the header is not usable
	 */
	private function serverInfos( string $os, array $server )
	{
		switch( $os )
		{
			case "AIX":
				if( count( $server ) < 5 )
				{
					return null;
				}
				return array(
					'os'		=> $os . ' ' . $server[3] . '.' . $server[2],
					'family'	=> $os,
					'kernel'	=> $server[4],
					'hostname'	=> $server[1],
				);
			case "Solaris":
				if( count( $server ) < 5 )
				{
					return null;
				}
				return array(
					'os'		=> $os . ' ' . $server[2] . ' ' . $server[4],
					'family'	=> $os,
					'kernel'	=> $server[3],
					'hostname'	=> $server[1],
				);
			default:
				if( count( $server ) < 3 || trim( $server[2], '()' ) === '' )
				{
					return null;
				}
				$infos	= array(
					'os'		=> $os,
					'family'	=> $os,
					'kernel'	=> $server[1],
					'hostname'	=> trim( $server[2], '()' ),
				);
				// Getting CPU arch if specified
				if( isset( $server[4] ) )
				{
					$infos['os']	.= ' ' . trim( $server[4], '_' );
				}
				return $infos;
		}
	}

	/**
	 * Extracts and formats a sar date as YYYY-MM-DD.
	 */
	private function extractDate( string $string ): string
	{
		// YYYY-MM-DD or YYYY/MM/DD format
		if( preg_match( '/([0-9]{4})[\/\-](0[1-9]|1[0-2])[\/\-](0[1-9]|[1-2][0-9]|3[0-1])/', $string, $data ) )
		{
			return $data[1] . '-' . $data[2] . '-' . $data[3];
		}
		// MM-DD-YYYY or MM/DD/YYYY format
		if( preg_match( '/(0[1-9]|1[0-2])[\/\-](0[1-9]|[1-2][0-9]|3[0-1])[\/\-]([0-9]{4})/', $string, $data ) )
		{
			return $data[3] . '-' . $data[1] . '-' . $data[2];
		}
		// MM-DD-YY or MM/DD/YY format
		if( preg_match( '/(0[1-9]|1[0-2])[\/\-](0[1-9]|[1-2][0-9]|3[0-1])[\/\-]([0-9]{2})/', $string, $data ) )
		{
			return '20' . $data[3] . '-' . $data[1] . '-' . $data[2];
		}

		// Any other format
		return 'unknown';
	}

	/**
	 * Converts a sar time (24h or 12h with AM/PM) to HH:MM, or HH:MM:SS.
	 * Unreadable times give midnight.
	 */
	private function normalizeTime( string $time, bool $withSeconds = false ): string
	{
		$key	= ( $withSeconds ? 's' : 'm' ) . $time;
		if( isset( $this->timeCache[$key] ) )
		{
			return $this->timeCache[$key];
		}

		$result	= $withSeconds ? '00:00:00' : '00:00';
		if( preg_match( '/^\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(?:([AaPp])[Mm])?\s*$/', $time, $m ) )
		{
			$hour		= (int)$m[1];
			$minute		= (int)$m[2];
			$second		= isset( $m[3] ) && $m[3] !== '' ? (int)$m[3] : 0;
			$meridiem	= isset( $m[4] ) ? strtoupper( $m[4] ) : '';

			$valid	= $minute < 60 && $second < 60;
			if( $meridiem !== '' )
			{
				$valid	= $valid && $hour >= 1 && $hour <= 12;
				$hour	= $hour % 12 + ( $meridiem === 'P' ? 12 : 0 );
			}
			else
			{
				$valid	= $valid && $hour < 24;
			}

			if( $valid )
			{
				$result	= sprintf( $withSeconds ? '%02d:%02d:%02d' : '%02d:%02d', $hour, $minute, $second );
			}
		}

		return $this->timeCache[$key] = $result;
	}

	/**
	 * Parses the sar data of one day.
	 *
	 * @param string $date Date of the data, empty for a single sar file (the date is then unknown here)
	 */
	private function parseData( string $data, string $os, string $date = '' ): void
	{
		$cfg		= $this->cfg;
		$out		=& $this->out;
		$ignore		= $cfg['sar']['blocks']['ignore'];
		$duplicates	= $cfg['sar']['columns']['duplicates'];

		// IFACE blocks
		$nbIfaceBlocks	= 0;

		// Did we have a reboot trace in that file ?
		$local_restart	= false;
		if( preg_match( "#([0-9]{2}:[0-9]{2}:[0-9]{2} ?[AP]?M?).*RESTART.*#i", $data, $matches ) === 1 )
		{
			$local_restart		= true;
			$this->restart++;
			$this->restartList[]	= trim( $date . " " . $this->normalizeTime( $matches[1], true ) );
		}

		if( $os == "Solaris" || $os == "AIX" )
		{
			// Join the lines of a block which are separated by empty lines
			$data	= preg_replace( "/(\r?\n){2,}([0-9]{2}:[1-9][0-9]:[0-9]{2})/", "\n$2", $data );
			$data	= preg_replace( "/(\r?\n){2,}([0-9][1-9]:[0-9]{2}:[0-9]{2})/", "\n$2", $data );
			$data	= preg_replace( "/(\r?\n){2,}([1-9]0:[0-9]{2}:[0-9]{2})/", "\n$2", $data );
			$data	= preg_replace( "/(\r?\n){2,}(00:0[1-9]:[0-9]{2})/", "\n$2", $data );

			if( $os == "AIX" )
			{
				$data	= preg_replace( "/[\n\r].*System configuration.*[\n\r]/i", "", $data );	// remove System configuration lines
			}
		}
		else
		{
			// Special trick since we have 2 CPU blocks, we rename the one about CPU interruptions
			$data	= str_replace( 'CPU  i000/s', 'iCPU  i000/s', $data );
			// And here's a third on sysstat 11+, about CPU and network
			$data	= str_replace( 'CPU   total/s', 'nCPU   total/s', $data );
		}

		// Separate data groups using empty lines
		$groups	= preg_split( "#\n\s*\n#Uis", $data );
		unset( $data );

		// If we face a single sar file, first group is the server informations
		if( empty( $date ) )
		{
			unset( $groups[0] );
		}

		$hour		= '';
		$previousColumn	= '';

		// For each data groups
		foreach( $groups as $group )
		{
			// Ignoring Average blocks
			if( substr( $group, 0, 7 ) == "Average" )
			{
				continue;
			}

			// Divide output by lines
			$lines	= explode( "\n", $group );

			// We ignore blocks of only one line
			if( count( $lines ) < 2 )
			{
				continue;
			}

			// Loop through lines, remove all spaces between columns and avoid splitting time string
			foreach( $lines as $key => $item )
			{
				$item		= preg_replace( '/\s([AP])M/', '_$1M', $item );
				$item		= preg_replace( array( '/\s{2,}/', '/[\t\n]/' ), ' ', $item );
				$item		= rtrim( $item );
				$lines[$key]	= explode( " ", $item );
			}

			$block		= '';
			$firstLine	= false;

			// Loop through lines to filter non-data values and send data values to output array
			foreach( $lines as $row_array )
			{
				// Ignoring empty or Average lines
				if( ( count( $row_array ) == 1 && empty( $row_array[0] ) ) || stripos( $row_array[0], 'Average' ) !== false )
				{
					continue;
				}

				// Storing line hour for column index, if we have one (Solaris again ...)
				if( !empty( $row_array[0] ) )
				{
					// Convert time to universal format
					$hour	= $this->normalizeTime( str_replace( '_', ' ', $row_array[0] ) );
				}

				// If we start a new block
				if( $hour == '00:00' || !$firstLine )
				{
					$firstLine	= true;
					$block		= isset( $row_array[1] ) ? $row_array[1] : '';

					// In case we have data post midnight at the end of a block
					if( !isset( $cfg['sar']['os'][$os][$block] ) )
					{
						$firstLine	= false;
						continue;
					}

					// Blocks to ignore
					if( in_array( $block, $ignore ) )
					{
						continue;
					}

					// Special renaming for IFACE block since we need both
					if( $block == 'IFACE' )
					{
						// As we can have multiple IFACE blocks with the same columns (in case of one or more reboots), we need to count the IFACE blocks we faced to determine which suffix it belongs to
						$block	.= ( $nbIfaceBlocks % 2 == 0 ) ? '-TRSF' : '-ERRS';
						$nbIfaceBlocks++;
					}

					// Use block to define the type of data we are facing
					if( empty( $out[$block]['config'] ) )
					{
						$out[$block]['config']	= $cfg['sar']['os'][$os][$block];
					}

					// Parsing all columns to get their title
					if( !empty( $out[$block]['columns'] ) )
					{
						continue;
					}
					else if( !empty( $out[$block]['config']['multiple'] ) )
					{
						for( $i = 2; $i < count( $row_array ); $i++ )
						{
							// We store the previous parsed column in case the current one exists multiple times
							if( in_array( $row_array[$i], $duplicates ) )
							{
								$row_array[$i]	.= '-' . $previousColumn;
							}

							$out[$block]['columns'][( $i - 2 )]	= $row_array[$i];
							$previousColumn				= $row_array[$i];
						}
					}
					else
					{
						for( $i = 1; $i < count( $row_array ); $i++ )
						{
							// Sometimes, a block can be splitted in more than one, so we try to detect that to avoid declaring twice some columns
							if( empty( $out[$block]['columns'] ) || !$local_restart || !in_array( $row_array[$i], $out[$block]['columns'] ) )
							{
								// We store the previous parsed column in case the current one exists multiple times
								if( in_array( $row_array[$i], $duplicates ) )
								{
									$row_array[$i]	.= '-' . $previousColumn;
								}
								// Special case for the tps block to avoid duplicate column names
								else if( $block == 'tps' )
								{
									$row_array[$i]	.= '-all';
								}

								if( $block == 'tps' && isset( $out[$block]['columns'] ) && in_array( $row_array[$i], $out[$block]['columns'] ) )
								{
									break;
								}

								$out[$block]['columns'][]	= $row_array[$i];
								$previousColumn			= $row_array[$i];
							}
						}
					}

					continue;
				}

				// Blocks to ignore
				if( in_array( $block, $ignore ) )
				{
					continue;
				}

				// If it's a repeat of the block headers, we ignore the line
				if( isset( $row_array[1] ) && $row_array[1] === $block )
				{
					continue;
				}

				// If we're running a block with multiple lines with the same hour
				if( !empty( $out[$block]['config']['multiple'] ) )
				{
					$subblock	= isset( $row_array[1] ) ? $row_array[1] : '';
					for( $i = 2; $i < count( $row_array ); $i++ )
					{
						$out[$block]['data'][$date . ' ' . $hour][$subblock][]	= $row_array[$i];
					}
				}
				else
				{
					for( $i = 1; $i < count( $row_array ); $i++ )
					{
						$out[$block]['data'][$date . ' ' . $hour][]	= $row_array[$i];
					}
				}
			}
		}
	}
}

/**
 * Parses the content of a sar text export.
 *
 * @return array array( 'success' => 1, 'data' => ..., 'infos' => ... ) or array( 'success' => 0, 'error' => ... )
 */
function parse_sar_info( string $data ): array
{
	$cfg	= require( dirname( __FILE__ ) . '/config.php' );
	$parser	= new SarParser( $cfg );

	return $parser->parse( $data );
}

?>