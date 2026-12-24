import { createRoot } from '@wordpress/element';
import { ThemeProvider } from '@wordpress/theme';
import '@wordpress/theme/design-tokens.css';
import '@wordpress/dataviews/build-style/style.css';
import { OverviewScreen } from './screens/OverviewScreen';
import { PostTypesScreen } from './screens/PostTypesScreen';
import { PostTypeEditorScreen } from './screens/PostTypeEditorScreen';
import { TaxonomiesScreen } from './screens/TaxonomiesScreen';
import { TaxonomyEditorScreen } from './screens/TaxonomyEditorScreen';
import { FieldGroupsScreen } from './screens/FieldGroupsScreen';
import { FieldGroupEditorScreen } from './screens/FieldGroupEditorScreen';
import { TablesScreen } from './screens/TablesScreen';
import { TableEditorScreen } from './screens/TableEditorScreen';
import { ViewsScreen } from './screens/ViewsScreen';
import { ViewEditorScreen } from './screens/ViewEditorScreen';
import { RecordsScreen } from './screens/RecordsScreen';
import { OptionsPagesScreen } from './screens/OptionsPagesScreen';
import { OptionsPageEditorScreen } from './screens/OptionsPageEditorScreen';
import { OptionsEditorScreen } from './screens/OptionsEditorScreen';
import { FormsScreen } from './screens/FormsScreen';
import { FormEditorScreen } from './screens/FormEditorScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import './style.scss';

function App() {
	const boot = window.alkamyCustomTypesBoot;
	if ( ! boot ) {
		return null;
	}

	let screen = <OverviewScreen boot={ boot } />;
	switch ( boot.screen ) {
		case 'post_types':
			screen = <PostTypesScreen boot={ boot } />;
			break;
		case 'post_type_editor':
			screen = <PostTypeEditorScreen boot={ boot } />;
			break;
		case 'taxonomies':
			screen = <TaxonomiesScreen boot={ boot } />;
			break;
		case 'taxonomy_editor':
			screen = <TaxonomyEditorScreen boot={ boot } />;
			break;
		case 'field_groups':
			screen = <FieldGroupsScreen boot={ boot } />;
			break;
		case 'field_group_editor':
			screen = <FieldGroupEditorScreen boot={ boot } />;
			break;
		case 'tables':
			screen = <TablesScreen boot={ boot } />;
			break;
		case 'table_editor':
			screen = <TableEditorScreen boot={ boot } />;
			break;
		case 'views':
			screen = <ViewsScreen boot={ boot } />;
			break;
		case 'view_editor':
			screen = <ViewEditorScreen boot={ boot } />;
			break;
		case 'records':
			screen = <RecordsScreen boot={ boot } />;
			break;
		case 'options_pages':
			screen = <OptionsPagesScreen boot={ boot } />;
			break;
		case 'options_page_editor':
			screen = <OptionsPageEditorScreen boot={ boot } />;
			break;
		case 'options_editor':
			screen = <OptionsEditorScreen boot={ boot } />;
			break;
		case 'forms':
			screen = <FormsScreen boot={ boot } />;
			break;
		case 'form_editor':
			screen = <FormEditorScreen boot={ boot } />;
			break;
		case 'settings':
			screen = <SettingsScreen boot={ boot } />;
			break;
		default:
			screen = <OverviewScreen boot={ boot } />;
			break;
	}

	return <ThemeProvider>{ screen }</ThemeProvider>;
}

const mount = document.getElementById( 'alkamy-custom-types-root' );
if ( mount ) {
	createRoot( mount ).render( <App /> );
}
