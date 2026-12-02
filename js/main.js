'use strict';

( function () {
	const LINE_COLORS	= ['#c0392b', '#e74c3c', '#9b59b6', '#8e44ad', '#2980b9', '#3498db', '#1abc9c', '#16a085', '#27ae60', '#2ecc71', '#f1c40f', '#f39c12', '#e67e22', '#d35400', '#bdc3c7', '#95a5a6', '#7f8c8d', '#34495e', '#2c3e50'];
	const CHART_BACKGROUND	= '#dadcde';
	const START_INFOS	= 'You can zoom on the graphs by selecting an area of one of them, pan with Shift + drag, then unzoom with a double-click.';
	const ICON_SELECTED	= './images/pdf_selected.png';
	const ICON_UNSELECTED	= './images/pdf_unselected.png';

	const state = {
		infos:		{},
		graphs:		[],		// every graph of the current file
		usedIds:	new Set(),
		menuActive:	'start',
		multiDays:	false,
		range:		null,		// current x zoom range shared by all the charts
		syncing:	false,
	};

	const timeCache	= new Map();

	// Draws a background in the chart itself, so that it is also there when exporting the chart as an image
	Chart.register( {
		id: 'canvasBackground',
		beforeDraw( chart, args, options ) {
			const ctx	= chart.ctx;
			ctx.save();
			ctx.globalCompositeOperation	= 'destination-over';
			ctx.fillStyle			= options.color || CHART_BACKGROUND;
			ctx.fillRect( 0, 0, chart.width, chart.height );
			ctx.restore();
		},
	} );

	function byId( id )
	{
		return document.getElementById( id );
	}

	// Add alert on top of the page (warning, danger, success, info)
	function addAlert( type, message )
	{
		const container	= byId( 'alert' );
		const alert	= document.createElement( 'div' );
		const close	= document.createElement( 'button' );

		alert.className	= 'alert alert-dismissible alert-' + type;
		close.type	= 'button';
		close.className	= 'btn-close';
		close.setAttribute( 'data-bs-dismiss', 'alert' );
		close.setAttribute( 'aria-label', 'Close' );
		alert.append( message, close );

		container.replaceChildren( alert );
		container.classList.remove( 'd-none' );
		scrollToTop();
	}

	function removeAlert()
	{
		byId( 'alert' ).classList.add( 'd-none' );
	}

	function scrollToTop()
	{
		window.scrollTo( { top: 0, behavior: 'smooth' } );
	}

	// Add an entry in a menu
	function addMenuEntry( title, menu, id )
	{
		const item	= document.createElement( 'a' );

		item.className		= 'dropdown-item';
		item.href		= '#';
		item.dataset.anchor	= id;
		item.dataset.menu	= menu;
		item.textContent	= title;

		byId( 'menu-' + menu ).nextElementSibling.append( item );
	}

	// Display server informations
	function displayInformations()
	{
		const infos	= state.infos;
		let text	= "SAR for the " + infos.server.os + " server " + infos.server.hostname + " (" + infos.server.kernel + ") from the " + infos.server.date + ".";

		// Did the server restarted during the day ?
		if( infos.restart > 0 )
		{
			text	+= " Please note, the server restarted " + infos.restart + " time(s) : " + infos.restart_list + " !";
		}

		byId( 'infos' ).textContent	= text;
	}

	// Converts a "[YYYY-MM-DD] HH:mm" label from the parser to a timestamp.
	// Without date (single day file), all the points are set on the same day.
	function labelToTime( label )
	{
		let time	= timeCache.get( label );
		if( time === undefined )
		{
			const hour	= /(\d{1,2}):(\d{2})\s*$/.exec( label );
			const date	= /(\d{4})-(\d{2})-(\d{2})/.exec( label );

			time	= new Date(
				date ? Number( date[1] ) : 2000,
				date ? Number( date[2] ) - 1 : 0,
				date ? Number( date[3] ) : 1,
				hour ? Number( hour[1] ) : 0,
				hour ? Number( hour[2] ) : 0
			).getTime();
			timeCache.set( label, time );
		}

		return time;
	}

	function toNumber( value )
	{
		const number	= parseFloat( value );

		return Number.isFinite( number ) ? number : null;
	}

	// Extract data from sar json
	function extractSarData( sar, idColumn, group, multiple )
	{
		group		= group || '';
		multiple	= multiple || 0;

		const times	= [];
		const series	= new Map();	// dataset name => values

		const push = function ( name, value ) {
			if( !series.has( name ) )
			{
				series.set( name, [] );
			}
			series.get( name ).push( toNumber( value ) );
		};

		Object.entries( sar ).forEach( function ( [hour, value] ) {
			times.push( labelToTime( hour ) );

			if( group.length > 0 )
			{
				push( group, value[group] ? value[group][idColumn] : null );
			}
			else if( multiple == 1 )
			{
				Object.entries( value ).forEach( function ( [cat, subvalue] ) {
					push( cat, subvalue[idColumn] );
				} );
			}
			else
			{
				push( '', value[idColumn] );
			}
		} );

		return { times: times, series: series };
	}

	// Chart.js configuration of a graph
	function chartConfig( graph )
	{
		const timeFormat	= state.multiDays ? 'yyyy-MM-dd HH:mm' : 'HH:mm';
		const nbDatasets	= graph.series.size;
		const showPoints	= graph.times.length <= 150;
		const onZoomed		= function ( context ) { syncRange( context.chart ); };

		const datasets	= [];
		let index	= 0;
		graph.series.forEach( function ( values, name ) {
			const color	= LINE_COLORS[index++ % LINE_COLORS.length];

			datasets.push( {
				label:			graph.multiple ? name : graph.column,
				data:			graph.times.map( function ( time, i ) { return { x: time, y: values[i] }; } ),
				borderColor:		color,
				backgroundColor:	color,
				pointRadius:		showPoints ? 2 : 0,
			} );
		} );

		return {
			type: 'line',
			data: { datasets: datasets },
			options: {
				aspectRatio:	graph.multiple ? Math.max( 3 - ( nbDatasets / 100 ), 0.8 ) : 3,
				animation:	false,
				parsing:	false,
				normalized:	true,
				spanGaps:	false,
				interaction:	{ mode: graph.multiple ? 'nearest' : 'index', axis: 'x', intersect: false },
				elements:	{ line: { borderWidth: 1.5 }, point: { hoverRadius: 4 } },
				plugins: {
					canvasBackground: { color: CHART_BACKGROUND },
					decimation: { enabled: true, algorithm: 'min-max' },
					legend: { labels: { boxWidth: 12 } },
					title: { display: true, text: graph.title },
					zoom: {
						limits: { x: { min: 'original', max: 'original' } },
						zoom: {
							mode:	'x',
							drag:	{ enabled: true, borderColor: 'rgba(255,255,255,0.3)', borderWidth: 5, backgroundColor: 'rgb(255,255,255)' },
							wheel:	{ enabled: false },
							pinch:	{ enabled: true },
							onZoomComplete: onZoomed,
						},
						pan: { enabled: true, mode: 'x', modifierKey: 'shift', onPanComplete: onZoomed },
					},
				},
				scales: {
					x: {
						type: 'time',
						time: {
							tooltipFormat:	timeFormat,
							displayFormats: {
								millisecond:	timeFormat,
								second:		timeFormat,
								minute:		timeFormat,
								hour:		timeFormat,
								day:		state.multiDays ? 'yyyy-MM-dd' : timeFormat,
								week:		timeFormat,
							},
						},
						title: { display: true, text: 'Timestamp' },
						ticks: { autoSkip: true, autoSkipPadding: 50, maxRotation: 0 },
					},
					y: {
						title: { display: true, text: graph.column },
					},
				},
			},
		};
	}

	// Share the zoom/pan of a chart with all the other charts
	function syncRange( source )
	{
		if( state.syncing )
		{
			return;
		}

		state.syncing	= true;
		state.range	= { min: source.scales.x.min, max: source.scales.x.max };
		state.graphs.forEach( function ( graph ) {
			if( graph.chart && graph.chart !== source )
			{
				graph.chart.zoomScale( 'x', state.range, 'none' );
			}
		} );
		state.syncing	= false;
	}

	// Reset charts zoom and pan
	function resetAllCharts()
	{
		state.range	= null;
		state.graphs.forEach( function ( graph ) {
			if( graph.chart )
			{
				graph.chart.resetZoom( 'none' );
			}
		} );
	}

	// Charts are only drawn when their category is displayed
	function drawCharts( category )
	{
		state.graphs.forEach( function ( graph ) {
			if( graph.destination === category && !graph.chart )
			{
				graph.chart	= new Chart( graph.canvas, chartConfig( graph ) );
				if( state.range )
				{
					graph.chart.zoomScale( 'x', state.range, 'none' );
				}
			}
		} );
	}

	function destroyCharts()
	{
		state.graphs.forEach( function ( graph ) {
			if( graph.chart )
			{
				graph.chart.destroy();
			}
		} );
		state.graphs	= [];
		state.usedIds.clear();
		state.range	= null;
	}

	// Draws a graph out of the page, to export it whatever the category currently displayed
	function graphToImage( graph, width )
	{
		const holder	= document.createElement( 'div' );
		const canvas	= document.createElement( 'canvas' );
		const config	= chartConfig( graph );

		holder.style.cssText	= 'position:fixed;left:-10000px;top:0;';
		canvas.width		= width;
		canvas.height		= Math.round( width / config.options.aspectRatio );
		holder.append( canvas );
		document.body.append( holder );

		config.options.responsive		= false;
		config.options.devicePixelRatio		= 1;
		const chart	= new Chart( canvas, config );
		if( state.range )
		{
			chart.zoomScale( 'x', state.range, 'none' );
		}
		chart.update( 'none' );

		const image	= { data: canvas.toDataURL( 'image/png' ), ratio: canvas.width / canvas.height };

		chart.destroy();
		holder.remove();

		return image;
	}

	// Generate a pdf with all the selected graphs
	function generatePDF()
	{
		const infos	= state.infos;
		const doc	= new window.jspdf.jsPDF( { compress: true, unit: 'px' } );
		doc.setProperties( {
			title:		"SAR graphs of " + infos.server.hostname + " for the " + infos.server.date,
			subject:	"SAR for the " + infos.server.os + " server " + infos.server.hostname + " (" + infos.server.kernel + ") from the " + infos.server.date,
			author:		'SAR Charts : https://github.com/Shadok/sarcharts',
			keywords:	'',
			creator:	'Shadok',
		} );

		const pageWidth		= doc.internal.pageSize.getWidth();
		const pageHeight	= doc.internal.pageSize.getHeight();
		const maxWidth		= pageWidth - 50;
		const maxHeight		= pageHeight - 50;
		const margin		= 15;

		doc.setFont( 'helvetica', 'bold' );
		doc.setFontSize( 16 );
		doc.text( "SAR Charts", 25, 25 );

		doc.setFontSize( 22 );
		doc.text( "SAR graphs for " + infos.server.hostname, pageWidth / 2, pageHeight / 2 - 33, { align: 'center' } );
		doc.setFontSize( 20 );
		doc.text( infos.server.os + " - " + infos.server.kernel + " - " + infos.server.date, pageWidth / 2, pageHeight / 2 + 33, { align: 'center' } );

		doc.setFontSize( 16 );
		doc.text( "https://github.com/Shadok/sarcharts", pageWidth - 25, pageHeight - 25, { align: 'right' } );

		doc.addPage();

		const pdfctxX	= 25;
		let pdfctxY	= 25;

		// For each selected graph
		document.querySelectorAll( '.graph .icon-pdf.selected' ).forEach( function ( icon ) {
			const graph	= state.graphs.find( function ( item ) { return item.id === icon.parentNode.id; } );
			if( !graph )
			{
				return;
			}

			const image		= graphToImage( graph, 1200 );
			const canvasWidth	= maxWidth;
			const canvasHeight	= canvasWidth / image.ratio;

			if( ( pdfctxY + canvasHeight ) > ( maxHeight + 25 ) )
			{
				doc.addPage();
				pdfctxY	= 25;
			}

			doc.addImage( image.data, 'PNG', pdfctxX, pdfctxY, canvasWidth, canvasHeight );
			pdfctxY	+= canvasHeight + margin;
		} );

		doc.setFont( 'helvetica', 'normal' );
		doc.setFontSize( 10 );
		const pageCount	= doc.internal.getNumberOfPages();
		for( let i = 2; i <= pageCount; i++ )
		{
			doc.setPage( i );
			doc.text( i + "/" + pageCount, pageWidth - 30, pageHeight - 10 );
		}

		doc.save( 'sar-' + infos.server.hostname.replace( /[^\w.-]/g, '_' ) + '.pdf' );
	}

	// Get some data to graph
	// os / sar data / limited columns to show / forced menu block destination
	function getGraphData( os, sar, limitColumns, destination )
	{
		limitColumns	= limitColumns || [];
		destination	= destination || '';

		if( typeof sar === 'undefined' || !sar.columns )
		{
			return;
		}

		let group	= '';
		// We may limit what to show when data has subcategories (ex: with cpu we limit to all insteand of showing a graph for each core)
		if( sar.config && sar.config.limit )
		{
			group	= sar.config.limit;
		}

		const multiple	= sar.config.multiple;
		const category	= sar.config.category.toLowerCase();
		if( destination.length == 0 )
		{
			destination	= category;
		}

		const addGraph = function ( idColumn, nameColumn ) {
			const titles	= lang.titles[category] && lang.titles[category][os];
			const title	= ( titles && titles[nameColumn] ) || nameColumn;
			const data	= extractSarData( sar.data || {}, idColumn, group, multiple );

			graphData( nameColumn, data, title, destination, multiple );
		};

		if( limitColumns.length > 0 )
		{
			limitColumns.forEach( function ( nameLimit ) {
				Object.entries( sar.columns ).forEach( function ( [idColumn, nameColumn] ) {
					if( nameLimit == nameColumn )
					{
						addGraph( idColumn, nameColumn );
					}
				} );
			} );
		}
		else
		{
			Object.entries( sar.columns ).forEach( function ( [idColumn, nameColumn] ) {
				addGraph( idColumn, nameColumn );
			} );
		}
	}

	// Add a graph in the page, it will be drawn when its category is displayed
	function graphData( column, data, title, destination, multiple )
	{
		const base	= destination + '-' + column.replace( /[&/\\#,+()$~%.'":*?<>{}\s]/g, '_' );
		let cid		= base;
		for( let n = 2; state.usedIds.has( cid ); n++ )
		{
			cid	= base + '_' + n;
		}
		state.usedIds.add( cid );

		const wrapper	= document.createElement( 'div' );
		const icon	= document.createElement( 'img' );
		const canvas	= document.createElement( 'canvas' );

		wrapper.className	= 'graph';
		wrapper.id		= 'a-' + cid;
		icon.className		= 'icon-pdf unselected';
		icon.src		= ICON_UNSELECTED;
		icon.alt		= 'Select this graph for the PDF export';
		icon.title		= 'Select this graph for the PDF export';
		canvas.className	= 'rounded';
		canvas.setAttribute( 'role', 'img' );
		canvas.setAttribute( 'aria-label', Array.isArray( title ) ? title[0] : title );
		wrapper.append( icon, canvas );

		byId( 'graph-' + destination ).append( wrapper );
		addMenuEntry( column, destination, wrapper.id );

		state.graphs.push( {
			id:		wrapper.id,
			destination:	destination,
			canvas:		canvas,
			column:		column,
			title:		title,
			times:		data.times,
			series:		data.series,
			multiple:	multiple == 1,
			chart:		null,
		} );
	}

	// Graph a resume
	function graphResume( sar, os )
	{
		switch( os )
		{
			case 'AIX':
				getGraphData( os, sar['%usr'], ['%usr', '%sys', '%wio'], 'resume' );
				getGraphData( os, sar['slots'], ['slots', 'odio/s'], 'resume' );
				break;
			case 'Linux':
				getGraphData( os, sar['runq-sz'], ['ldavg-1', 'ldavg-5', 'ldavg-15'], 'resume' );
				getGraphData( os, sar['CPU'], ['%user', '%usr', '%nice', '%iowait'], 'resume' );
				getGraphData( os, sar['kbmemfree'], ['%memused', '%swpused'], 'resume' );
				getGraphData( os, sar['DEV'], ['%util'], 'resume' );
				break;
			case 'Solaris':
				getGraphData( os, sar['%usr'], ['%usr', '%sys', '%wio'], 'resume' );
				getGraphData( os, sar['freemem'], ['freemem', 'freeswap'], 'resume' );
				break;
		}
	}

	// Display a menu (start page or a graphs category)
	function showMenu( menu )
	{
		document.querySelectorAll( '.nav-menu.active' ).forEach( function ( link ) { link.classList.remove( 'active' ); } );
		byId( 'menu-' + menu ).classList.add( 'active' );

		if( state.menuActive !== 'start' )
		{
			byId( 'graph-' + state.menuActive ).classList.add( 'd-none' );
		}
		state.menuActive	= menu;

		if( menu !== 'start' )
		{
			byId( 'graph-' + menu ).classList.remove( 'd-none' );
			drawCharts( menu );
		}
	}

	// Back to the start page
	function resetDisplay()
	{
		showMenu( 'start' );

		document.querySelectorAll( '.nav-graph, .nav-pdf' ).forEach( function ( element ) { element.classList.add( 'd-none' ); } );
		document.querySelectorAll( 'div.dropdown-menu' ).forEach( function ( menu ) { menu.replaceChildren(); } );
		document.querySelectorAll( '[id^=graph-]' ).forEach( function ( container ) { container.replaceChildren(); } );
		byId( 'start' ).classList.remove( 'd-none' );
		byId( 'infos' ).textContent	= START_INFOS;

		destroyCharts();
	}

	// Initiate graphing process
	function initGraph( data )
	{
		destroyCharts();

		state.infos	= data.infos;
		// Time format differ if we graph a multiple days sar file
		state.multiDays	= data.infos.nb_days > 1;
		timeCache.clear();

		const os	= data.infos.server.family;
		displayInformations();

		// Put the more important data on the resume section
		graphResume( data.data, os );

		// Graph all we have on the other menus entries
		Object.values( data.data ).forEach( function ( block ) {
			getGraphData( os, block );
		} );

		// Show the menu entries which have graphs (e.g. Solaris and AIX don't report network data in sar)
		document.querySelectorAll( 'li.nav-graph' ).forEach( function ( item ) {
			const hasGraphs	= item.querySelector( '.dropdown-menu' ).children.length > 0;
			item.classList.toggle( 'd-none', !hasGraphs );
		} );
		document.querySelectorAll( '.nav-pdf' ).forEach( function ( element ) { element.classList.remove( 'd-none' ); } );

		byId( 'start' ).classList.add( 'd-none' );
		showMenu( 'resume' );
	}

	async function uploadFile( event )
	{
		event.preventDefault();
		removeAlert();

		const file	= byId( 'sarfile-upload' ).files[0];
		if( !file )
		{
			addAlert( 'warning', "Please choose a SAR text file first!" );
			return;
		}

		const loading	= byId( 'sarfile-manual-loading' );
		const button	= byId( 'submit-manual' );
		const form_data	= new FormData();
		form_data.append( 'file', file );

		loading.classList.remove( 'd-none' );
		button.disabled	= true;

		try
		{
			const response	= await fetch( './lib/uploadSA.php', { method: 'POST', body: form_data, cache: 'no-store' } );
			const data	= await response.json().catch( function () { return null; } );

			if( !data )
			{
				addAlert( 'danger', "Unable to load the given text file!" );
			}
			else if( data.success == 0 )
			{
				addAlert( 'danger', data.error );
			}
			else
			{
				// Let's graph baby !
				initGraph( data );
			}
		}
		catch( error )
		{
			addAlert( 'danger', "Unable to load the given text file!" );
		}
		finally
		{
			loading.classList.add( 'd-none' );
			button.disabled	= false;
		}
	}

	document.addEventListener( 'DOMContentLoaded', function () {
		byId( 'upload-form' ).addEventListener( 'submit', uploadFile );

		// Main menu buttons click
		document.querySelectorAll( '.nav-menu' ).forEach( function ( link ) {
			link.addEventListener( 'click', function ( event ) {
				event.preventDefault();

				const menu	= link.id.replace( 'menu-', '' );
				if( menu === 'start' )
				{
					resetDisplay();
				}
				else
				{
					scrollToTop();
					showMenu( menu );
				}
			} );
		} );

		byId( 'menu-pdf' ).addEventListener( 'click', function ( event ) {
			event.preventDefault();

			if( document.querySelector( '.graph .icon-pdf.selected' ) )
			{
				removeAlert();
				generatePDF();
			}
			else
			{
				addAlert( 'warning', "Please select at least one graph to export in PDF!" );
			}
		} );

		// Submenu buttons click
		document.body.addEventListener( 'click', function ( event ) {
			const item	= event.target.closest( '.dropdown-item[data-anchor]' );
			if( !item )
			{
				return;
			}

			event.preventDefault();
			showMenu( item.dataset.menu );
			byId( item.dataset.anchor ).scrollIntoView( { behavior: 'smooth' } );
		} );

		// PDF selection
		document.body.addEventListener( 'click', function ( event ) {
			const icon	= event.target.closest( 'img.icon-pdf' );
			if( !icon )
			{
				return;
			}

			const selected	= icon.classList.toggle( 'selected' );
			icon.classList.toggle( 'unselected', !selected );
			icon.src	= selected ? ICON_SELECTED : ICON_UNSELECTED;
		} );

		// Double-click on a graph
		document.body.addEventListener( 'dblclick', function ( event ) {
			if( event.target.closest( '.graph' ) )
			{
				resetAllCharts();
			}
		} );
	} );
} )();
