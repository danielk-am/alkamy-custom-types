import apiFetch from '@wordpress/api-fetch';

const ROOT = '/alkamy-custom-types/v1';

export interface ListResponse<T> {
	items: T[];
	total: number;
	total_pages: number;
}

export function buildQuery( params: Record<string, string | number | undefined> ): string {
	const search = new URLSearchParams();
	Object.entries( params ).forEach( ( [ k, v ] ) => {
		if ( v !== undefined && v !== '' ) {
			search.set( k, String( v ) );
		}
	} );
	const qs = search.toString();
	return qs ? `?${ qs }` : '';
}

export async function apiGet<T>( path: string ): Promise<T> {
	return apiFetch<T>( { path: `${ ROOT }${ path }`, method: 'GET' } );
}

export async function apiPost<T>( path: string, data: Record<string, unknown> = {} ): Promise<T> {
	return apiFetch<T>( { path: `${ ROOT }${ path }`, method: 'POST', data } );
}

export async function apiPut<T>( path: string, data: Record<string, unknown> = {} ): Promise<T> {
	return apiFetch<T>( { path: `${ ROOT }${ path }`, method: 'PUT', data } );
}

export async function apiDelete<T = { deleted: boolean }>( path: string ): Promise<T> {
	return apiFetch<T>( { path: `${ ROOT }${ path }`, method: 'DELETE' } );
}

export function downloadTextFile( filename: string, content: string, mime = 'text/plain;charset=utf-8' ): void {
	const blob = new Blob( [ content ], { type: mime } );
	const url = URL.createObjectURL( blob );
	const a = document.createElement( 'a' );
	a.href = url;
	a.download = filename;
	document.body.appendChild( a );
	a.click();
	a.remove();
	URL.revokeObjectURL( url );
}
