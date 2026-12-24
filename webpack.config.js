const path = require( 'path' );
const defaultConfig = require( '@wordpress/scripts/config/webpack.config' );
const DependencyExtractionWebpackPlugin = require( '@wordpress/dependency-extraction-webpack-plugin' );

const BUNDLED_PACKAGES = [
	'@wordpress/theme',
	'@wordpress/admin-ui',
	'@wordpress/dataviews',
	'@wordpress/icons',
];

function shouldBundle( request ) {
	if ( request.endsWith( '.css' ) || request.endsWith( '.scss' ) ) {
		return true;
	}
	return BUNDLED_PACKAGES.some(
		( pkg ) => request === pkg || request.startsWith( `${ pkg }/` )
	);
}

module.exports = {
	...defaultConfig,
	entry: {
		index: path.resolve( __dirname, 'assets/src/index.tsx' ),
		editor: path.resolve( __dirname, 'assets/src/editor/index.tsx' ),
		frontend: path.resolve( __dirname, 'assets/src/frontend/index.ts' ),
		'blocks/custom-form/index': path.resolve(
			__dirname,
			'blocks/custom-form/index.tsx'
		),
	},
	module: {
		...defaultConfig.module,
		rules: [
			...defaultConfig.module.rules,
			{
				test: /\.css$/,
				sideEffects: true,
			},
		],
	},
	plugins: [
		...defaultConfig.plugins.filter(
			( plugin ) =>
				plugin.constructor.name !== 'DependencyExtractionWebpackPlugin'
		),
		new DependencyExtractionWebpackPlugin( {
			requestToExternal( request ) {
				if ( shouldBundle( request ) ) {
					return false;
				}
				return undefined;
			},
			requestToHandle( request ) {
				if ( shouldBundle( request ) ) {
					return false;
				}
				return undefined;
			},
		} ),
	],
};
