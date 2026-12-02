# SAR Charts
SAR Charts is a web interface to display the data, provided by SAR (System Activity Report, from [sysstat](https://github.com/sysstat/sysstat "sysstat git repo") package) on Linux and Unix servers, with charts.

Freely inspired from [https://sarchart.dotsuresh.com/](https://sarchart.dotsuresh.com/ "demo website"), created by Suresh Raju ([https://github.com/sargraph/sargraph.github.io](https://github.com/sargraph/sargraph.github.io "git repo")).  
Many thanks to Sébastien Godard for creating and maintaining sysstat : https://github.com/sysstat/sysstat.

## Demo
You can see and test a demo at [https://sarcharts.tuxfamily.org](https://sarcharts.tuxfamily.org "SAR Charts demo"), thanks to the [TuxFamily](https://www.tuxfamily.org/ "TuxFamily homepage") folks :)

## Dependencies
All the libraries are bundled in the repository (no CDN, no build step), in `js/vendor` and `css`:
* [Bootstrap](https://getbootstrap.com/ "Bootstrap homepage") 5.3 and the [Bootswatch](https://bootswatch.com/ "Bootswatch homepage") free [Slate](https://bootswatch.com/slate/ "Slate theme homepage") theme
* [Chart.js](https://www.chartjs.org/ "Chart.js homepage") 4.6, its plugin [chartjs-plugin-zoom](https://github.com/chartjs/chartjs-plugin-zoom "chartjs-plugin-zoom repository") 3.0 and the [date-fns adapter](https://github.com/chartjs/chartjs-adapter-date-fns "chartjs-adapter-date-fns repository") 3.0
* [Hammer.js](https://hammerjs.github.io/ "Hammer.js homepage") 2.0 (touch gestures of the zoom plugin)
* [jsPDF](https://github.com/parallax/jsPDF "jsPDF repository") 4.2

## SAR compatibility
The only broken thing you will see, if you use a sar file from a more recent sysstat package than i have tested and implemented, is some graphs with "undefined" as a title or data not graphed.  
I have tested SAR Charts with these OS and sysstat versions :
* AIX 6.1
* CentOS 6 to 7
* RHEL 3 to 10
* SLES 11
* Solaris 8 to 11
* Ubuntu 12.04 to 26.04
* Sysstat 5.0.5 to 12.7.7

## How it works ?
SAR exported text file parsing is done by parseSA.php and config.php.  
Each SAR data block is named with it's first data column name and classed into a category, according to config.php.  
As we can have some duplicates in the columns names, the code do some renaming in known cases.
config help structuring the data, and can restrict data when we are in a block with multiple lines with the same hour (e.g.: the CPU main block with a line for each core - and one for all of them - for each time entry).

Then, the object is grabbed in json format by the main.min.js file (minified from main.js) which displays the graphs, grouped by categories (as the exception of the "Resume" category, which i define in the javascript). The graphs of a category are only drawn when it is displayed.

## Configuration
You need a webserver with PHP enabled (PHP 7.4 and superior, tested up to 8.4) to serve this web interface.  
Uploaded files are parsed straight from PHP's temporary upload folder: nothing is stored on the server, so no folder needs to be writable.  
If you need to analyze big files, check the `upload_max_filesize`, `post_max_size` and `memory_limit` settings of PHP.

## Tests
A smoke test checks that the parser reads all the files of the `examples` folder: `php tests/parse_examples.php`

## License
SAR Charts is available under the [GNU GPL v3 license](https://www.gnu.org/licenses/gpl-3.0.en.html "GNU GPL v3 license").
